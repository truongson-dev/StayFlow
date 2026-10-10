package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.CreateResourceCommand
import com.diid.stayflow.property.application.command.CreateRoomCommand
import com.diid.stayflow.property.application.command.RoomDetails
import com.diid.stayflow.property.application.port.inbound.CreateRoomUseCase
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.toResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class CreateRoomService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : CreateRoomUseCase {
    override fun execute(input: CreateRoomCommand): RoomResult =
        workflow
            .create(
                CreateResourceCommand(input.actor, input.accommodationId, input.details),
                repository,
                RoomDetails::toResource,
            ).toResult()
}
