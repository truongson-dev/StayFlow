package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.CreateFloorCommand
import com.diid.stayflow.property.application.command.CreateResourceCommand
import com.diid.stayflow.property.application.command.FloorDetails
import com.diid.stayflow.property.application.port.inbound.CreateFloorUseCase
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.service.mapper.toResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class CreateFloorService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : CreateFloorUseCase {
    override fun execute(input: CreateFloorCommand): FloorResult =
        workflow
            .create(
                CreateResourceCommand(input.actor, input.accommodationId, input.details),
                repository,
                FloorDetails::toResource,
            ).toResult()
}
