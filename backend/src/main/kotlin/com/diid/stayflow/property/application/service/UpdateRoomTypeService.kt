package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.RoomTypeDetails
import com.diid.stayflow.property.application.command.UpdateResourceCommand
import com.diid.stayflow.property.application.command.UpdateRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.UpdateRoomTypeUseCase
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.application.service.mapper.changeResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class UpdateRoomTypeService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : UpdateRoomTypeUseCase {
    override fun execute(input: UpdateRoomTypeCommand): RoomTypeResult =
        workflow
            .update(
                UpdateResourceCommand(input.actor, input.accommodationId, input.resourceId, input.details),
                repository,
                RoomTypeDetails::changeResource,
            ).toResult()
}
