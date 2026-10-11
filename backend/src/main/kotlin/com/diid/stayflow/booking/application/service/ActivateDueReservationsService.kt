package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ActivateDueReservationsUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationActivationFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock

class ActivateDueReservationsService(
    private val repository: ReservationRepository,
    private val rooms: ReservationRoomOccupancy,
    private val locked: LockedReservationReader,
    private val occupancy: ReservationOccupancy,
    private val work: ReservationUnitOfWork,
    private val clock: Clock,
    private val failures: ReservationActivationFailures,
    private val audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
) : ActivateDueReservationsUseCase {
    private var cursor: ReservationActivationCandidate? = null

    /** Bounded rotating discovery avoids starving later stays when an earlier room cannot activate. */
    @Synchronized override fun execute(): Int {
        val candidates =
            work.execute {
                val page = repository.activationCandidates(clock.instant(), cursor, 100)
                if (page.isEmpty() && cursor != null) repository.activationCandidates(clock.instant(), null, 100) else page
            }
        cursor = candidates.lastOrNull()
        var activated = 0
        for (candidate in candidates) {
            try {
                val changed =
                    work.execute transaction@{
                        val scope = rooms.accommodationId(candidate.roomId) ?: return@transaction false
                        // Scope/room before reservation, matching registration, edits and close.
                        val current = locked.read(scope, candidate.id, available = true)
                        val now = clock.instant()
                        if (!current.needsOccupancy(now)) return@transaction false
                        val activated = occupancy.apply(scope, current, now).occupancyAppliedAt != null
                        if (activated) {
                            audit.record(
                                com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent(
                                    scope,
                                    "stay.activated",
                                    "SYSTEM",
                                    null,
                                    "reservation",
                                    current.id,
                                    now,
                                    details = mapOf("source" to "scheduled_arrival"),
                                    links = listOf("room" to current.roomId),
                                ),
                            )
                        }
                        activated
                    }
                if (changed) activated++
            } catch (failure: Exception) {
                failures.report(candidate.id, failure)
            }
        }
        return activated
    }
}
