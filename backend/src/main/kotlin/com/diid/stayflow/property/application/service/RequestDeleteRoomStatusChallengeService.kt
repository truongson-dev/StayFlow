package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.DeleteRoomStatusCommand
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomStatusChallengeUseCase
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class RequestDeleteRoomStatusChallengeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : RequestDeleteRoomStatusChallengeUseCase {
    override fun execute(input: DeleteRoomStatusCommand): PropertyChallengeResult =
        workflow.challenge(DeleteResourceCommand(input.actor, input.accommodationId, CatalogKind.ROOM_STATUS, input.resourceId), repository)
}
