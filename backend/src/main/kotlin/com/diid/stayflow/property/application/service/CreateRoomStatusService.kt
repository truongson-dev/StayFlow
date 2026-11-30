package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.CreateResourceCommand
import com.diid.stayflow.property.application.command.CreateRoomStatusCommand
import com.diid.stayflow.property.application.command.RoomStatusDetails
import com.diid.stayflow.property.application.port.inbound.CreateRoomStatusUseCase
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.application.service.mapper.toResource
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class CreateRoomStatusService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : CreateRoomStatusUseCase {
    override fun execute(input: CreateRoomStatusCommand): RoomStatusResult =
        workflow
            .create(
                CreateResourceCommand(input.actor, input.accommodationId, input.details),
                repository,
                RoomStatusDetails::toResource,
            ).toResult()
}
