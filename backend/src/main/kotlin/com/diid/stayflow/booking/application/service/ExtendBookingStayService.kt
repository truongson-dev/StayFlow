package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ExtendBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import java.time.Clock

/**
 * Booking already authorized its actor and checked its rooms: no capability check, staff activity or booking hold;
 * joins the caller's transaction. An overdue booking stay reopens to the new check-out (decision B4).
 */
class ExtendBookingStayService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : ExtendBookingStayUseCase {
    override fun execute(command: ExtendBookingStayCommand): ReservationResult =
        boundary.execute {
            work.execute {
                stays
                    .extendBookingStay(
                        command.accommodationId,
                        command.reservationId,
                        command.expiresAt,
                        clock.instant(),
                    ).toResult()
            }
        }
}
