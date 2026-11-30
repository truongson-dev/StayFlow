package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.MarkRoomDirtyUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import java.time.Clock

class MarkRoomDirtyService(
    private val work: PropertyUnitOfWork,
    private val accommodations: AccommodationRepository,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val clock: Clock,
    private val audit: PropertyAudit,
) : MarkRoomDirtyUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean =
        work.execute checkout@{
            accommodations.find(accommodationId, true) ?: return@checkout false
            val room = rooms.find(accommodationId, roomId, true) ?: return@checkout false
            val dirty = statuses.list(accommodationId, true, 0, 4).singleOrNull { it.code == "DIRTY" } ?: return@checkout false
            val changed = room.checkout(dirty, clock.instant())
            if (changed != room) {
                rooms.save(changed)
                audit.recordRoomTransition(room, changed, statuses.find(accommodationId, room.roomStatusId)?.code, dirty.code, "CHECKOUT")
            }
            true
        }
}
