package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CloseBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import java.time.Clock
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

/** Booking already authorized its actor: no capability check or staff activity; joins the caller's transaction. */
class CloseBookingStayService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : CloseBookingStayUseCase {
    override fun execute(command: CloseBookingStayCommand) =
        boundary.execute {
            if (command.closedAt.isAfter(clock.instant())) invalid("A stay cannot be closed in the future")
            work.execute { stays.close(command.accommodationId, command.reservationId, command.closedAt) }
            Unit
        }
}
