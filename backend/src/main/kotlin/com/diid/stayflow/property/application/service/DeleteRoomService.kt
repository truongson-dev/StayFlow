package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomCommand
import com.diid.stayflow.property.application.port.inbound.DeleteRoomUseCase
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class DeleteRoomService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : DeleteRoomUseCase {
    override fun execute(input: VerifiedDeleteRoomCommand): RoomResult =
        workflow
            .delete(
                VerifiedDeleteResourceCommand(
                    DeleteResourceCommand(input.action.actor, input.action.accommodationId, CatalogKind.ROOM, input.action.resourceId),
                    input.challengeId,
                    input.code,
                ),
                repository,
            ) { resource, now -> resource.deactivate(now) }
            .toResult()
}
