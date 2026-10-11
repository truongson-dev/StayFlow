package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.GuestCheckoutResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

/**
 * `POST /api/booking/guest/checkout-request`: the guest's own stay asks to check out. While other rooms of the booking
 * stay in house only this room opens a persisted reservation checkout intent (B73); a single room, the last one in
 * house or a booking whose checkout already started runs `initiate(GUEST)` of the whole booking.
 * A standalone walk-in opens its own persisted departure attempt; no booking is created. So does a group the desk
 * admitted at an external PMS hotel (T11), without a price; every other stay there asks nothing of StayFlow.
 * A new request the guest made tells the desk (K4) once it committed; the desk's own workflow does not.
 */
class RequestGuestCheckoutService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val flow: CheckoutFlow,
    private val notices: GuestCheckoutRequestNotices,
    private val read: ReadGuestCheckoutUseCase,
    private val reservations: ManagedReservationRepository,
    private val desk: ManagedReservationDesk,
    private val reservationFlow: ReservationCheckoutFlow,
) : RequestGuestCheckoutUseCase {
    override fun execute(): GuestCheckoutResult =
        bookingOperation {
            val scope = access.guest(write = false)
            val managed = work.execute { reservations.findStay(scope.id, scope.actorId()) }
            if (managed !is ExternalStay) access.requireFolio(scope)
            if (managed != null && managed.bookingId != null && work.execute { reservationFlow.guest(scope, managed.id) } != null) {
                return@bookingOperation requireNotNull(read.execute()) { "Requested checkout is readable" }
            }
            // A booked stay leaves individually while another room remains in house or has yet to arrive.
            // Serialize the routing decision and persisted intent with whole-booking checkout on the booking lock.
            val individual =
                managed?.let {
                    work.execute {
                        val bookingId = it.bookingId
                        val ownRoom =
                            if (bookingId != null) {
                                bookings.find(scope.id, bookingId, lock = true) ?: missing()
                                bookings.findStayRoom(scope.id, it.id) ?: missing()
                            } else {
                                null
                            }
                        val rows = bookingId?.let { id -> bookings.rooms(scope.id, listOf(id)) }.orEmpty()
                        val independent =
                            bookingId == null ||
                                (
                                    bookings.findCheckout(scope.id, bookingId) == null &&
                                        rows.any { sibling ->
                                            sibling.id != ownRoom?.id &&
                                                sibling.status in setOf(BookingRoomStatus.IN_HOUSE, BookingRoomStatus.PENDING)
                                        }
                                )
                        if (!independent) return@execute null
                        val (row, _) = desk.lockedStay(scope, it.id)
                        val (intent, created) = reservationFlow.begin(scope, row, CheckoutTrigger.GUEST)
                        Triple(row, intent, created)
                    }
                }
            if (individual != null) {
                val (row, intent, created) = individual
                if (created) notices.reservationRequested(scope.id, row.id, row.roomId, row.code, intent.requestedAt)
                return@bookingOperation requireNotNull(read.execute()) { "Requested checkout is readable" }
            }
            val row = work.execute { bookings.findStayRoom(scope.id, scope.actorId()) } ?: missing()
            if (row.status != BookingRoomStatus.IN_HOUSE) {
                conflict(
                    "The stay is not in house",
                    "BOOKING_INVALID_STATE",
                    mapOf(
                        "status" to row.status.name,
                        "reason" to "STAY_NOT_IN_HOUSE",
                    ),
                )
            }
            val room = flow.requestRoom(scope, row)
            if (room != null) {
                if (room.created) notices.roomRequested(scope.id, row.bookingId, row.id, room.requestedAt)
                return@bookingOperation requireNotNull(read.execute()) { "Requested checkout is readable" }
            }
            val checkout = flow.initiate(scope, row.bookingId, CheckoutTrigger.GUEST).checkout ?: error("Initiate returns the workflow")
            if (checkout.triggerSource == CheckoutTrigger.GUEST.name && checkout.finalizedAt == null) {
                notices.requested(scope.id, row.bookingId, checkout.id, scope.now)
            }
            requireNotNull(read.execute()) { "Requested checkout is readable" }
        }
}
