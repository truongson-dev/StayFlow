package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeUseCase
import com.diid.stayflow.property.application.query.ReadResourceQuery
import com.diid.stayflow.property.application.query.ReadRoomTypeQuery
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class ReadRoomTypeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : ReadRoomTypeUseCase {
    override fun execute(input: ReadRoomTypeQuery): RoomTypeResult =
        workflow.read(ReadResourceQuery(input.actor, input.accommodationId, CatalogKind.ROOM_TYPE, input.resourceId), repository).toResult()
}
