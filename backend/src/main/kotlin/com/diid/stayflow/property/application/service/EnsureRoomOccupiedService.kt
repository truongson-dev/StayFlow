package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.EnsureRoomOccupiedUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import java.time.Clock

class EnsureRoomOccupiedService(
    private val work: PropertyUnitOfWork,
    private val accommodations: AccommodationRepository,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val clock: Clock,
    private val audit: PropertyAudit,
) : EnsureRoomOccupiedUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean =
        work.execute occupancy@{
            val accommodation = accommodations.find(accommodationId, true) ?: return@occupancy false
            if (accommodation.status != "active" || accommodation.deletedAt != null) return@occupancy false
            val room = rooms.find(accommodationId, roomId, true) ?: return@occupancy false
            if (!room.isActive) return@occupancy false
            // The contract has exactly four unique codes per accommodation. Scope lock protects catalog edits.
            val activeStatuses = statuses.list(accommodationId, true, 0, 4)
            val current = activeStatuses.singleOrNull { it.id == room.roomStatusId } ?: return@occupancy false
            val occupied = activeStatuses.singleOrNull { it.code == "OCCUPIED" } ?: return@occupancy false
            // PMS may have occupied the room before reservation registration or activation.
            if (current.code == "OCCUPIED") return@occupancy true
            val changed = room.occupy(current, occupied, clock.instant()) ?: return@occupancy false
            rooms.save(changed)
            audit.recordRoomTransition(room, changed, current.code, occupied.code, "STAY_OCCUPIED")
            true
        }
}
