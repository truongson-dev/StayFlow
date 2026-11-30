package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.CreateResourceCommand
import com.diid.stayflow.property.application.command.CreateRoomTypeCommand
import com.diid.stayflow.property.application.command.RoomTypeDetails
import com.diid.stayflow.property.application.port.inbound.CreateRoomTypeUseCase
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.application.service.mapper.toResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class CreateRoomTypeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : CreateRoomTypeUseCase {
    override fun execute(input: CreateRoomTypeCommand): RoomTypeResult =
        workflow
            .create(
                CreateResourceCommand(input.actor, input.accommodationId, input.details),
                repository,
                RoomTypeDetails::toResource,
            ).toResult()
}
