package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.DeleteRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.RequestDeleteRoomTypeChallengeUseCase
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class RequestDeleteRoomTypeChallengeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : RequestDeleteRoomTypeChallengeUseCase {
    override fun execute(input: DeleteRoomTypeCommand): PropertyChallengeResult =
        workflow.challenge(DeleteResourceCommand(input.actor, input.accommodationId, CatalogKind.ROOM_TYPE, input.resourceId), repository)
}
