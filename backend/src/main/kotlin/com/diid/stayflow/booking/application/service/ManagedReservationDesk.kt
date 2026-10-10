package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository

class ManagedReservationDesk(
    private val reservations: ManagedReservationRepository,
    private val accessStays: ReservationRepository,
    private val checker: RoomAvailabilityChecker,
    private val scopes: ReservationScopeReader,
    private val billing: ReservationBilling,
    private val bookings: BookingRepository,
    private val bookingDesk: BookingDesk,
    private val audit: BookingAudit,
) {
    /**
     * Advisory rooms/types, accommodation/room rows, then stay; matches booked arrivals and room moves. Only a stay
     * StayFlow prices is changed here: an [ExternalStay]'s room and dates belong to its external PMS (T11).
     */
    fun locked(
        scope: BookingScope,
        id: String,
        targetRoomId: String? = null,
        targetRoomTypeId: String? = null,
    ): Pair<ManagedReservation, Reservation> {
        val (stay, access) =
            locked(
                scope,
                id,
                targetRoomId,
                targetRoomTypeId,
                checkout = false,
            ) { lock -> reservations.findStay(scope.id, id, lock) }
        return when (stay) {
            is ManagedReservation -> {
                stay to access
            }

            is ExternalStay -> {
                conflict(
                    "The accommodation's external PMS keeps this stay's room and dates",
                    "RESERVATION_PMS_EXTERNAL_NO_FOLIO",
                )
            }
        }
    }

    /** [locked] for any stay the desk admitted, a group an external PMS hotel keeps the money of included (T11). */
    fun lockedStay(
        scope: BookingScope,
        id: String,
    ): Pair<AdmittedStay, Reservation> =
        locked(scope, id, null, null, checkout = true) { lock -> reservations.findStay(scope.id, id, lock) }

    private fun <T : AdmittedStay> locked(
        scope: BookingScope,
        id: String,
        targetRoomId: String?,
        targetRoomTypeId: String?,
        checkout: Boolean,
        find: (Boolean) -> T?,
    ): Pair<T, Reservation> {
        val observed = find(false) ?: missing("Managed reservation not found")
        // Existing booking workflows lock their commercial root before rooms; use the same order for admitted rows.
        observed.bookingId?.let { bookingId ->
            bookings.find(scope.id, bookingId, lock = true) ?: missing("Booking not found")
            if (!checkout && bookings.findStayRoom(scope.id, id)?.checkoutRequestedAt != null) {
                conflict("Finish or cancel the room checkout already requested", "RESERVATION_BOOKING_CHECKOUT_STARTED")
            }
        }
        val roomIds = listOfNotNull(observed.roomId, targetRoomId).distinct().sorted()
        checker.lock(scope.id, roomIds, listOfNotNull(observed.roomTypeId, targetRoomTypeId))
        roomIds.forEach { scopes.require(scope.id, it, lock = true, available = false) }
        val current = find(true) ?: missing("Managed reservation not found")
        if (current.roomId != observed.roomId) conflict("Reservation moved; reload it", "RESERVATION_STALE")
        val access =
            accessStays.find(current.id, lock = true)?.takeIf { it.accommodationId == scope.id } ?: missing("Reservation not found")
        current.bookingId?.let { bookingId ->
            val checkout = bookings.findCheckout(scope.id, bookingId)
            if (checkout != null && checkout.finalizedAt == null) {
                conflict("Finish or cancel the booking checkout already in progress", "RESERVATION_BOOKING_CHECKOUT_STARTED")
            }
        }
        return current to access
    }

    fun price(
        scope: BookingScope,
        current: ManagedReservation,
        description: String,
    ) {
        billing.open(scope.id, current.id, null)
        reservations.update(current)
        if (current.bookingId == null) {
            billing.roomCharge(scope.id, current.id, description, current.roomTotal, scope.author())
        } else {
            // The original booking may own a voucher; preserve its commercial redemption against all sold rooms.
            val booking = bookings.find(scope.id, current.bookingId) ?: missing()
            val rows = bookings.rooms(scope.id, listOf(booking.id)).filter { it.status.charged }
            bookingDesk.charge(scope, booking, rows, rows.fold(0L) { sum, row -> Math.addExact(sum, row.roomTotal) })
        }
    }

    fun record(
        scope: BookingScope,
        reservation: AdmittedStay,
        action: String,
        details: Map<String, Any?>,
    ) {
        audit.record(
            BookingAuditEvent(
                scope.id,
                action,
                scope.author().type,
                scope.author().id,
                "reservation",
                reservation.id,
                scope.now,
                details = details,
                links = listOf("room" to reservation.roomId) + listOfNotNull(reservation.bookingId?.let { "booking" to it }),
            ),
        )
    }
}
