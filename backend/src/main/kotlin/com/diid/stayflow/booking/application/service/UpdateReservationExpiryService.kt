package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.UpdateReservationExpiryCommand
import com.diid.stayflow.booking.application.port.inbound.UpdateReservationExpiryUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import java.time.Clock

class UpdateReservationExpiryService(
    private val stays: ReservationStays,
    private val authorization: ReservationAuthorization,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
    private val activity: ReservationStaffActivity,
    private val locked: LockedReservationReader,
) : UpdateReservationExpiryUseCase {
    override fun execute(command: UpdateReservationExpiryCommand): ReservationResult =
        boundary.execute {
            work.execute {
                stays.lockBookingRoomOf(command.accommodationId, command.reservationId)
                authorization.requireCapability(command.actor, command.accommodationId, ReservationCapability.UPDATE_EXPIRY, lock = true)
                val previous = locked.read(command.accommodationId, command.reservationId, available = true)
                stays
                    .extend(command.accommodationId, command.reservationId, command.expiresAt, clock.instant())
                    .also {
                        activity.append(
                            command.actor,
                            command.accommodationId,
                            "reservation.reservation.update",
                            "RESERVATION",
                            it.id,
                            clock.instant(),
                            mapOf(
                                "expiresAt" to it.expiresAt.toString(),
                                "previousExpiresAt" to previous.expiresAt.toString(),
                                "roomId" to it.roomId,
                            ),
                        )
                    }.toResult()
            }
        }
}
