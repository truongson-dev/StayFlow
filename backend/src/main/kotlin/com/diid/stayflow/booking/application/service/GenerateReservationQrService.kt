package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.GenerateReservationQrCommand
import com.diid.stayflow.booking.application.port.inbound.GenerateReservationQrUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.GuestCredentialResult
import java.time.Clock

class GenerateReservationQrService(
    private val locked: LockedReservationReader,
    private val authorization: ReservationAuthorization,
    private val credentials: GuestCredentialIssuer,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
    private val activity: ReservationStaffActivity,
) : GenerateReservationQrUseCase {
    override fun execute(command: GenerateReservationQrCommand): GuestCredentialResult =
        boundary.execute {
            work.execute {
                authorization.requireCapability(command.actor, command.accommodationId, ReservationCapability.GENERATE_QR, lock = true)
                val current = locked.read(command.accommodationId, command.reservationId, available = true)
                credentials.issue(current, command.accommodationId, clock.instant()).also {
                    activity.append(
                        command.actor,
                        command.accommodationId,
                        "reservation.qr.generate",
                        "RESERVATION",
                        current.id,
                        clock.instant(),
                        mapOf("roomId" to current.roomId),
                    )
                }
            }
        }
}
