package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ObservePmsStayCommand
import com.diid.stayflow.booking.application.port.inbound.ObservePmsStayUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.domain.model.ReservationPmsStay
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock
import java.util.UUID
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

class ObservePmsStayService(
    private val work: ReservationUnitOfWork,
    private val scopes: ReservationScopeReader,
    private val reservations: ReservationRepository,
    private val stays: ReservationPmsStayRepository,
    private val checkout: ReservationCheckout,
    private val clock: Clock,
    private val boundary: ReservationBoundary,
) : ObservePmsStayUseCase {
    override fun execute(command: ObservePmsStayCommand): Boolean =
        boundary.execute {
            work.execute {
                scopes.require(command.accommodationId, command.roomId, lock = true, available = true)
                val now = clock.instant()
                if (command.occupied) {
                    val identity = command.identity ?: return@execute false
                    if (listOf(identity.accountId, identity.bookingId, identity.roomStayId).any {
                            it.isBlank()
                        }
                    ) {
                        invalid("PMS stay identity must be complete")
                    }
                    val existing =
                        stays.find(
                            command.accommodationId,
                            identity.accountId,
                            identity.roomStayId,
                            command.roomId,
                        )
                    val pending = reservations.pendingCheckoutsForRoom(command.roomId, now)
                    val active = pending.singleOrNull { it.expiresAt > now }
                    val linked = existing?.reservationId ?: active?.id?.takeIf { stays.forReservation(it).isEmpty() }
                    stays.save(
                        (
                            existing
                                ?: ReservationPmsStay(
                                    UUID.randomUUID().toString(),
                                    command.accommodationId,
                                    identity.accountId,
                                    identity.bookingId,
                                    identity.roomStayId,
                                    command.roomId,
                                    null,
                                    null,
                                    now,
                                    now,
                                )
                        ).copy(reservationId = linked, updatedAt = now),
                    )
                    true
                } else if (command.dirty) {
                    val stay = stays.latest(command.accommodationId, command.roomId) ?: return@execute false
                    checkout.finishPmsStay(stay, now)
                    true
                } else {
                    false
                }
            }
        }
}
