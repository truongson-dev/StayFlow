package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.RoomStatusDetails
import com.diid.stayflow.property.application.command.UpdateResourceCommand
import com.diid.stayflow.property.application.command.UpdateRoomStatusCommand
import com.diid.stayflow.property.application.port.inbound.UpdateRoomStatusUseCase
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.application.service.mapper.changeResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class UpdateRoomStatusService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : UpdateRoomStatusUseCase {
    override fun execute(input: UpdateRoomStatusCommand): RoomStatusResult =
        workflow
            .update(
                UpdateResourceCommand(input.actor, input.accommodationId, input.resourceId, input.details),
                repository,
                RoomStatusDetails::changeResource,
            ).toResult()
}
