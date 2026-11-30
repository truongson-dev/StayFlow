package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.RoomDetails
import com.diid.stayflow.property.application.command.UpdateResourceCommand
import com.diid.stayflow.property.application.command.UpdateRoomCommand
import com.diid.stayflow.property.application.port.inbound.UpdateRoomUseCase
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.changeResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class UpdateRoomService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : UpdateRoomUseCase {
    override fun execute(input: UpdateRoomCommand): RoomResult =
        workflow
            .update(
                UpdateResourceCommand(input.actor, input.accommodationId, input.resourceId, input.details),
                repository,
                RoomDetails::changeResource,
            ).toResult()
}
