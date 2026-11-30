package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.DeleteRoomCommand
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomChallengeUseCase
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class RequestDeleteRoomChallengeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : RequestDeleteRoomChallengeUseCase {
    override fun execute(input: DeleteRoomCommand): PropertyChallengeResult =
        workflow.challenge(DeleteResourceCommand(input.actor, input.accommodationId, CatalogKind.ROOM, input.resourceId), repository)
}
