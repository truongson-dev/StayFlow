package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadRoomStatusUseCase
import com.diid.stayflow.property.application.query.ReadResourceQuery
import com.diid.stayflow.property.application.query.ReadRoomStatusQuery
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class ReadRoomStatusService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : ReadRoomStatusUseCase {
    override fun execute(input: ReadRoomStatusQuery): RoomStatusResult =
        workflow
            .read(
                ReadResourceQuery(input.actor, input.accommodationId, CatalogKind.ROOM_STATUS, input.resourceId),
                repository,
            ).toResult()
}
