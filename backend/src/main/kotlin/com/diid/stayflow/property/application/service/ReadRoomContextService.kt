package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.RoomContextResult
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadRoomContextService(
    private val work: PropertyUnitOfWork,
    private val repository: RoomRepository,
) : ReadRoomContextUseCase {
    override fun execute(roomId: String): RoomContextResult? =
        work.execute {
            repository
                .findSnapshotById(
                    roomId,
                )?.let { RoomContextResult(it.id, it.accommodationId, it.isActive, it.code, it.statusGeneration) }
        }
}
