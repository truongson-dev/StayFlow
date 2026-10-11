package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.MarkRoomVacantUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import java.time.Clock

class MarkRoomVacantService(
    private val work: PropertyUnitOfWork,
    private val accommodations: AccommodationRepository,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val clock: Clock,
    private val audit: PropertyAudit,
) : MarkRoomVacantUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean =
        work.execute vacate@{
            accommodations.find(accommodationId, true) ?: return@vacate false
            val room = rooms.find(accommodationId, roomId, true) ?: return@vacate false
            // The contract has exactly four unique codes per accommodation. Scope lock protects catalog edits.
            val active = statuses.list(accommodationId, true, 0, 4)
            val ready = active.singleOrNull { it.code == "READY" } ?: return@vacate false
            val current = active.singleOrNull { it.id == room.roomStatusId } ?: return@vacate true
            val changed = room.vacate(current, ready, clock.instant())
            if (changed != room) {
                rooms.save(changed)
                audit.recordRoomTransition(room, changed, current.code, ready.code, "STAY_VACATED")
            }
            true
        }
}
