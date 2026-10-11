package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.MoveBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.MoveBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import java.time.Clock

/**
 * Booking already authorized its actor and checked the new room under its locks: no capability check, staff activity
 * or booking hold; joins the caller's transaction (B39).
 */
class MoveBookingStayService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : MoveBookingStayUseCase {
    override fun execute(command: MoveBookingStayCommand): ReservationResult =
        boundary.execute {
            work.execute {
                stays.moveBookingStay(command.accommodationId, command.reservationId, command.roomId, clock.instant()).toResult()
            }
        }
}
