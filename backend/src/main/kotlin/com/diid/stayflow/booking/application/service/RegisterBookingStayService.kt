package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.RegisterBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.domain.model.StayKind
import java.time.Clock

/** Booking already authorized its actor: no capability check or staff activity; joins the caller's transaction. */
class RegisterBookingStayService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : RegisterBookingStayUseCase {
    override fun execute(command: RegisterBookingStayCommand): RegisteredReservationResult =
        boundary.execute {
            work.execute {
                stays.register(
                    command.accommodationId,
                    command.roomId,
                    command.startsAt,
                    command.expiresAt,
                    clock.instant(),
                    kind = StayKind.BOOKING,
                    reservationId = command.reservationId,
                )
            }
        }
}
