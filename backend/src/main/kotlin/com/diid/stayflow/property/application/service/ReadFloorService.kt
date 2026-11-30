package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadFloorUseCase
import com.diid.stayflow.property.application.query.ReadFloorQuery
import com.diid.stayflow.property.application.query.ReadResourceQuery
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class ReadFloorService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : ReadFloorUseCase {
    override fun execute(input: ReadFloorQuery): FloorResult =
        workflow.read(ReadResourceQuery(input.actor, input.accommodationId, CatalogKind.FLOOR, input.resourceId), repository).toResult()
}
