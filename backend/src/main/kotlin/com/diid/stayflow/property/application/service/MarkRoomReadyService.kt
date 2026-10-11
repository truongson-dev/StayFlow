package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.MarkRoomReadyUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import java.time.Clock

class MarkRoomReadyService(
    private val work: PropertyUnitOfWork,
    private val accommodations: AccommodationRepository,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val clock: Clock,
    private val audit: PropertyAudit,
) : MarkRoomReadyUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
        expectedGeneration: Long?,
    ): Boolean =
        work.execute cleaned@{
            // An external PMS stays authoritative for room status and mirrors its own cleaning.
            val accommodation = accommodations.find(accommodationId, true) ?: return@cleaned false
            if (!accommodation.native) return@cleaned false
            val room = rooms.find(accommodationId, roomId, true) ?: return@cleaned false
            if (expectedGeneration == null || room.statusGeneration != expectedGeneration) return@cleaned false
            val catalog = statuses.list(accommodationId, true, 0, 4)
            val current = catalog.singleOrNull { it.id == room.roomStatusId } ?: return@cleaned false
            val ready = catalog.singleOrNull { it.code == "READY" } ?: return@cleaned false
            val changed = room.clean(current, ready, clock.instant())
            if (changed == room) return@cleaned false
            rooms.save(changed)
            audit.recordRoomTransition(room, changed, current.code, ready.code, "CLEANING_COMPLETED")
            true
        }
}
