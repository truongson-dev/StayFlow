package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.DeleteRoomTypeUseCase
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class DeleteRoomTypeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : DeleteRoomTypeUseCase {
    override fun execute(input: VerifiedDeleteRoomTypeCommand): RoomTypeResult =
        workflow
            .delete(
                VerifiedDeleteResourceCommand(
                    DeleteResourceCommand(input.action.actor, input.action.accommodationId, CatalogKind.ROOM_TYPE, input.action.resourceId),
                    input.challengeId,
                    input.code,
                ),
                repository,
            ) { resource, now -> resource.deactivate(now) }
            .toResult()
}
