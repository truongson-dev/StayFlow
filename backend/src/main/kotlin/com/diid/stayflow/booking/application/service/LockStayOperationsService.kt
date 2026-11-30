package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.LockStayOperationsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository

/** Shares checkout's locks, without imposing management's prohibition on a checkout already in progress. */
class LockStayOperationsService(
    private val bookings: BookingRepository,
    private val reservations: ReservationRepository,
    private val checker: RoomAvailabilityChecker,
    private val scopes: ReservationScopeReader,
    private val catalog: BookingRoomCatalog,
) : LockStayOperationsUseCase {
    override fun booking(
        accommodationId: String,
        bookingId: String,
    ) = bookingOperation {
        bookings.find(accommodationId, bookingId, lock = true) ?: missing("Booking not found")
        Unit
    }

    override fun reservation(
        accommodationId: String,
        reservationId: String,
    ) = bookingOperation {
        val observed =
            reservations.find(reservationId)?.takeIf { it.accommodationId == accommodationId }
                ?: missing("Reservation not found")
        val booked = bookings.findStayRoom(accommodationId, reservationId)
        booked?.let { bookings.find(accommodationId, it.bookingId, lock = true) ?: missing("Booking not found") }
        val room = catalog.rooms(accommodationId, setOf(observed.roomId)).singleOrNull() ?: missing("Room not found")
        checker.lock(accommodationId, listOf(observed.roomId), listOf(room.roomTypeId))
        scopes.require(accommodationId, observed.roomId, lock = true, available = false)
        val current =
            reservations.find(reservationId, lock = true)?.takeIf { it.accommodationId == accommodationId }
                ?: missing("Reservation not found")
        if (current.roomId != observed.roomId) conflict("Reservation moved; reload it", "RESERVATION_STALE")
        Unit
    }
}
