package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.HasBookingRoomHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingInHouseStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingOwnedStaysUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.query.BookingRoomHoldQuery
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import java.time.Instant

class BookingRoomHoldService(
    private val lock: LockBookingRoomUseCase,
    private val holds: HasBookingRoomHoldUseCase,
    private val owned: ReadBookingOwnedStaysUseCase,
    private val inHouse: ReadBookingInHouseStayUseCase,
    private val managed: ManagedReservationRepository,
) : ReservationBookings {
    override fun lockRoom(
        accommodationId: String,
        roomId: String,
    ) = bookings { lock.execute(accommodationId, roomId) }

    override fun holdsRoom(
        accommodationId: String,
        roomId: String,
        startsAt: Instant,
        expiresAt: Instant,
        reservationId: String?,
    ) = bookings { holds.execute(BookingRoomHoldQuery(accommodationId, roomId, startsAt, expiresAt, reservationId)) }

    override fun ownedStays(
        accommodationId: String,
        reservationIds: Collection<String>,
    ) = bookings { owned.execute(accommodationId, reservationIds) }

    override fun inHouse(
        accommodationId: String,
        reservationId: String,
    ) = managed.findStay(accommodationId, reservationId)?.let { it.status == BookingRoomStatus.IN_HOUSE }
        ?: bookings { inHouse.execute(accommodationId, reservationId) }

    private fun <T> bookings(block: () -> T): T =
        try {
            block()
        } catch (failure: BookingOperationException) {
            throw ReservationFailure("RESERVATION_UNAVAILABLE", ReservationFailureKind.UNAVAILABLE, "Booking holds are unavailable")
        }
}
