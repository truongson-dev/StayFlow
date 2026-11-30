package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.RecordPmsOccupancyCommand
import com.diid.stayflow.booking.application.port.inbound.RecordPmsOccupancyUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock

class RecordPmsOccupancyService(
    private val work: ReservationUnitOfWork,
    private val scopes: ReservationScopeReader,
    private val repository: ReservationRepository,
    private val clock: Clock,
    private val boundary: ReservationBoundary,
) : RecordPmsOccupancyUseCase {
    override fun execute(command: RecordPmsOccupancyCommand) =
        boundary.execute {
            work.execute {
                scopes.require(command.accommodationId, command.roomId, lock = true, available = true)
                val now = clock.instant()
                val pending = repository.pendingCheckoutsForRoom(command.roomId, now)
                // A preceding occupied stay still needs its own checkout before the next can activate.
                if (pending.none { it.occupancyAppliedAt != null && it.expiresAt <= now }) {
                    pending.forEach { snapshot ->
                        val current = repository.find(snapshot.id, lock = true) ?: return@forEach
                        if (current.needsOccupancy(now)) repository.save(current.applyOccupancy(now))
                    }
                }
            }
        }
}
