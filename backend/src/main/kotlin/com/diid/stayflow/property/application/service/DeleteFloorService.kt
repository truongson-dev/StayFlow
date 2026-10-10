package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteFloorCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.port.inbound.DeleteFloorUseCase
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class DeleteFloorService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : DeleteFloorUseCase {
    override fun execute(input: VerifiedDeleteFloorCommand): FloorResult =
        workflow
            .delete(
                VerifiedDeleteResourceCommand(
                    DeleteResourceCommand(input.action.actor, input.action.accommodationId, CatalogKind.FLOOR, input.action.resourceId),
                    input.challengeId,
                    input.code,
                ),
                repository,
            ) { resource, now -> resource.deactivate(now) }
            .toResult()
}
