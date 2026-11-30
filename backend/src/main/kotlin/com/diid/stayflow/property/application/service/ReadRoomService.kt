package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadRoomUseCase
import com.diid.stayflow.property.application.query.ReadResourceQuery
import com.diid.stayflow.property.application.query.ReadRoomQuery
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadRoomService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : ReadRoomUseCase {
    override fun execute(input: ReadRoomQuery): RoomResult =
        workflow.read(ReadResourceQuery(input.actor, input.accommodationId, CatalogKind.ROOM, input.resourceId), repository).toResult()
}
