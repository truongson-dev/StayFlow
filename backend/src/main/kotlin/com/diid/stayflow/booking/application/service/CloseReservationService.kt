package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CloseReservationCommand
import com.diid.stayflow.booking.application.port.inbound.CloseReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import java.time.Clock

class CloseReservationService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
    private val authorization: ReservationAuthorization,
    private val activity: ReservationStaffActivity,
) : CloseReservationUseCase {
    override fun execute(command: CloseReservationCommand): ReservationResult =
        boundary.execute {
            work.execute {
                authorization.requireCapability(command.actor, command.accommodationId, ReservationCapability.UPDATE_EXPIRY, lock = true)
                stays
                    .closeStaffStay(command.accommodationId, command.reservationId, clock.instant())
                    .also {
                        activity.append(
                            command.actor,
                            command.accommodationId,
                            "reservation.reservation.update",
                            "RESERVATION",
                            it.id,
                            clock.instant(),
                            mapOf("operation" to "close", "expiresAt" to it.expiresAt.toString(), "roomId" to it.roomId),
                        )
                    }.toResult()
            }
        }
}
