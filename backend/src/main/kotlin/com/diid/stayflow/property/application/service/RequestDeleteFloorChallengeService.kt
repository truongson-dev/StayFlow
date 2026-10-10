package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteFloorCommand
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.port.inbound.RequestDeleteFloorChallengeUseCase
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class RequestDeleteFloorChallengeService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : RequestDeleteFloorChallengeUseCase {
    override fun execute(input: DeleteFloorCommand): PropertyChallengeResult =
        workflow.challenge(DeleteResourceCommand(input.actor, input.accommodationId, CatalogKind.FLOOR, input.resourceId), repository)
}
