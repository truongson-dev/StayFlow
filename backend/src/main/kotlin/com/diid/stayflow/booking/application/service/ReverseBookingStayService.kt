package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReverseBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.ReverseBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomRelease
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.StayEnd
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock

/**
 * Booking already authorized its actor and checked the reversal under the booking lock; joins the caller's transaction.
 * Under the room → stay locks the stay ends through the same closer as a checkout ([ReservationCheckout.closeStay]: its
 * open tasks withdrawn by the clerk), then the occupied room is given back as OPERA Cloud's Reverse Check In lets the
 * clerk set its housekeeping status: DIRTY with one cleaning task when the guest used it ([ReservationCheckout.vacate]),
 * otherwise READY again. A stay that never occupied its room, or a room a newer stay occupies, is left alone.
 */
class ReverseBookingStayService(
    private val locked: LockedReservationReader,
    private val repository: ReservationRepository,
    private val checkout: ReservationCheckout,
    private val rooms: ReservationRoomRelease,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : ReverseBookingStayUseCase {
    override fun execute(command: ReverseBookingStayCommand): Int =
        boundary.execute {
            work.execute {
                val current = locked.read(command.accommodationId, command.reservationId, available = false)
                val withdrawn = checkout.closeStay(current, StayEnd.checkInReversed(command.actorType, command.actorId))
                when {
                    command.dirty -> {
                        checkout.vacate(current, clock.instant())
                    }

                    current.occupancyAppliedAt != null && !repository.hasLaterOccupancy(current) -> {
                        rooms.markVacant(current.accommodationId, current.roomId)
                    }
                }
                withdrawn
            }
        }
}
