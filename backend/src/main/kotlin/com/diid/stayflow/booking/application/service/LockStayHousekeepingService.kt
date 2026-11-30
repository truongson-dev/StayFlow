package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.LockStayHousekeepingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository

/** Booking owns the stay lock order; Task must not lock a reservation after locking its work item. */
class LockStayHousekeepingService(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val reservations: ReservationRepository,
) : LockStayHousekeepingUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    ) {
        bookingOperation {
            work.execute {
                val initial =
                    bookings.findStayRoom(accommodationId, reservationId)
                        ?: conflict("Stay is no longer available", "BOOKING_INVALID_STATE")
                val booking =
                    bookings.find(accommodationId, initial.bookingId, lock = true)
                        ?: conflict("Stay is no longer available", "BOOKING_INVALID_STATE")
                val room =
                    bookings.findStayRoom(accommodationId, reservationId)
                        ?: conflict("Stay is no longer available", "BOOKING_INVALID_STATE")
                val stay =
                    reservations.find(reservationId, lock = true)
                        ?: conflict("Stay is no longer available", "BOOKING_INVALID_STATE")
                if (booking.status != BookingStatus.CHECKED_IN || room.status != BookingRoomStatus.IN_HOUSE ||
                    room.roomId != roomId || stay.roomId != roomId || stay.accommodationId != accommodationId ||
                    room.checkoutRequestedAt != null || bookings.findCheckout(accommodationId, booking.id) != null
                ) {
                    conflict("Stay changed; refresh the task", "BOOKING_INVALID_STATE")
                }
            }
        }
    }
}
