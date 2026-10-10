package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.FloorDetails
import com.diid.stayflow.property.application.command.UpdateFloorCommand
import com.diid.stayflow.property.application.command.UpdateResourceCommand
import com.diid.stayflow.property.application.port.inbound.UpdateFloorUseCase
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.service.mapper.changeResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class UpdateFloorService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : UpdateFloorUseCase {
    override fun execute(input: UpdateFloorCommand): FloorResult =
        workflow
            .update(
                UpdateResourceCommand(input.actor, input.accommodationId, input.resourceId, input.details),
                repository,
                FloorDetails::changeResource,
            ).toResult()
}
