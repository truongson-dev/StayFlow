package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.RegisterReservationCommand
import com.diid.stayflow.booking.application.port.inbound.RegisterReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.booking.domain.exception.ReservationCodeCollision
import com.diid.stayflow.booking.domain.model.StayKind
import java.time.Clock

class RegisterReservationService(
    private val stays: ReservationStays,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
    private val authorization: ReservationAuthorization,
    private val activity: ReservationStaffActivity,
) : RegisterReservationUseCase {
    override fun execute(command: RegisterReservationCommand): RegisteredReservationResult =
        boundary.execute operation@{
            // Codes are pre-checked under the accommodation lock; the retry only guards a writer that bypasses it.
            for (attempt in 0..10) {
                try {
                    return@operation work.registrationAttempt {
                        stays.lockBookingRoom(command.accommodationId, command.roomId)
                        authorization.requireCapability(
                            command.actor,
                            command.accommodationId,
                            ReservationCapability.UPDATE_EXPIRY,
                            lock = true,
                        )
                        // Registration also issues guest credentials, so both existing capabilities are required.
                        authorization.requireCapability(
                            command.actor,
                            command.accommodationId,
                            ReservationCapability.GENERATE_QR,
                            lock = true,
                        )
                        val now = clock.instant()
                        val registered =
                            stays.register(
                                command.accommodationId,
                                command.roomId,
                                command.startsAt,
                                command.expiresAt,
                                now,
                                kind = StayKind.GUEST_QR,
                            )
                        val reservation = registered.reservation
                        activity.append(
                            command.actor,
                            command.accommodationId,
                            "reservation.reservation.update",
                            "RESERVATION",
                            reservation.id,
                            now,
                            mapOf(
                                "operation" to "create",
                                "roomId" to reservation.roomId,
                                "startsAt" to reservation.startsAt.toString(),
                                "expiresAt" to reservation.expiresAt.toString(),
                            ),
                        )
                        activity.append(
                            command.actor,
                            command.accommodationId,
                            "reservation.qr.generate",
                            "RESERVATION",
                            reservation.id,
                            now,
                            mapOf("roomId" to reservation.roomId),
                        )
                        registered
                    }
                } catch (collision: ReservationCodeCollision) {
                    if (attempt ==
                        10
                    ) {
                        throw ReservationOperationException(
                            "RESERVATION_CODE_UNAVAILABLE",
                            ReservationOperationFailureKind.UNAVAILABLE,
                            "Could not allocate a reservation code after 10 retries",
                        )
                    }
                }
            }
            error("Unreachable registration attempt")
        }
}
