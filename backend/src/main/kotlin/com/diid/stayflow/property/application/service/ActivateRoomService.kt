package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.ActivateResourceCommand
import com.diid.stayflow.property.application.command.VerifiedActivateResourceCommand
import com.diid.stayflow.property.application.command.VerifiedActivateRoomCommand
import com.diid.stayflow.property.application.port.inbound.ActivateRoomUseCase
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ActivateRoomService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : ActivateRoomUseCase {
    override fun execute(input: VerifiedActivateRoomCommand): RoomResult =
        workflow
            .activate(
                VerifiedActivateResourceCommand(
                    ActivateResourceCommand(input.action.actor, input.action.accommodationId, CatalogKind.ROOM, input.action.resourceId),
                    input.challengeId,
                    input.code,
                ),
                repository,
            ) { resource, now -> resource.activate(now) }
            .toResult()
}
