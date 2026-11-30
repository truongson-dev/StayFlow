package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.RoomOutOfOrderFactsQuery
import com.diid.stayflow.property.application.result.RoomOutOfOrderFactResult
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadRoomOutOfOrderFactsService(
    private val work: PropertyUnitOfWork,
    private val rooms: RoomRepository,
) : ReadRoomOutOfOrderFactsUseCase {
    override fun execute(query: RoomOutOfOrderFactsQuery): List<RoomOutOfOrderFactResult> {
        if (query.accommodationId.isBlank()) invalid("Accommodation identifier must not be blank")
        if (!query.until.isAfter(query.from)) invalid("until must be after from")
        return work.execute {
            rooms
                .outOfOrderPeriods(query.accommodationId, query.from, query.until)
                .map { RoomOutOfOrderFactResult(it.roomId, it.startedAt, it.endedAt) }
        }
    }
}
