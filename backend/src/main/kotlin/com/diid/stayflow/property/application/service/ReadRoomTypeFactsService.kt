package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.RoomTypeFactResult
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class ReadRoomTypeFactsService(
    private val work: PropertyUnitOfWork,
    private val types: RoomTypeRepository,
) : ReadRoomTypeFactsUseCase {
    override fun execute(accommodationId: String): List<RoomTypeFactResult> {
        if (accommodationId.isBlank()) invalid("Accommodation identifier must not be blank")
        return work.execute {
            types.list(accommodationId, null, 0, Int.MAX_VALUE).map {
                RoomTypeFactResult(it.id, it.code, it.name, it.standardAdult, it.standardChildren, it.maxAdult, it.maxChildren, it.isActive)
            }
        }
    }
}
