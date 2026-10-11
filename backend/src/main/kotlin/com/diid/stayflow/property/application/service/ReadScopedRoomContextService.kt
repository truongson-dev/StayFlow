package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.RoomContextResult
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadScopedRoomContextService(
    private val work: PropertyUnitOfWork,
    private val accommodations: AccommodationRepository,
    private val rooms: RoomRepository,
) : ReadScopedRoomContextUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
        lock: Boolean,
    ): RoomContextResult? =
        work.execute scoped@{
            // Enforce Property's scope-before-resource lock order even when called without a preceding context read.
            if (lock && accommodations.find(accommodationId, true) == null) return@scoped null
            (if (lock) rooms.find(accommodationId, roomId, true) else rooms.findSnapshot(accommodationId, roomId))?.let {
                RoomContextResult(it.id, it.accommodationId, it.isActive, it.code, it.statusGeneration)
            }
        }
}
