package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomStatusCommand
import com.diid.stayflow.property.application.port.inbound.DeleteRoomStatusUseCase
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class DeleteRoomStatusService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : DeleteRoomStatusUseCase {
    override fun execute(input: VerifiedDeleteRoomStatusCommand): RoomStatusResult =
        workflow
            .delete(
                VerifiedDeleteResourceCommand(
                    DeleteResourceCommand(
                        input.action.actor,
                        input.action.accommodationId,
                        CatalogKind.ROOM_STATUS,
                        input.action.resourceId,
                    ),
                    input.challengeId,
                    input.code,
                ),
                repository,
            ) { resource, now -> resource.deactivate(now) }
            .toResult()
}
