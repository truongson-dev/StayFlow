package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.result.ReservationAccessResult
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock

/**
 * The stay's room and its guest's access window, which every guest-facing context checks against now. A booking stay
 * still in house past its planned check-out keeps a window open until the booking checks it out (REQ-05); Booking is
 * asked only for such an overdue stay. [ReservationAccessResult.admittedAt] is the booking stay's last check-in, so a
 * token of a reversed check-in stays refused once the room is checked in again (CI-05).
 */
class ReadReservationAccessService(
    private val repository: ReservationRepository,
    private val bookings: ReservationBookings,
    private val admissions: BookingRepository,
    private val clock: Clock,
) : ReadReservationAccessUseCase {
    override fun execute(reservationId: String) =
        repository.findSnapshot(reservationId)?.let { stay ->
            val now = clock.instant()
            val inHouse = stay.overdue(now) && bookings.inHouse(stay.accommodationId, stay.id)
            val admittedAt = admissions.findAdmittedAt(stay.accommodationId, stay.id)
            ReservationAccessResult(
                stay.roomId,
                stay.guestAccessEnd(now, inHouse),
                stay.startsAt,
                admittedAt,
                inHouse,
            )
        }
}
