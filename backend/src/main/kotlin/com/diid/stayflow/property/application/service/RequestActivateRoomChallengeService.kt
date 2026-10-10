package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.ActivateResourceCommand
import com.diid.stayflow.property.application.command.ActivateRoomCommand
import com.diid.stayflow.property.application.port.inbound.RequestActivateRoomChallengeUseCase
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class RequestActivateRoomChallengeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : RequestActivateRoomChallengeUseCase {
    override fun execute(input: ActivateRoomCommand): PropertyChallengeResult =
        workflow.activateChallenge(
            ActivateResourceCommand(input.actor, input.accommodationId, CatalogKind.ROOM, input.resourceId),
            repository,
        )
}
