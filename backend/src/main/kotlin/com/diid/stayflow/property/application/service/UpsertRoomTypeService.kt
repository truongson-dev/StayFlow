package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.CreateRoomTypeCommand
import com.diid.stayflow.property.application.command.UpdateRoomTypeCommand
import com.diid.stayflow.property.application.command.UpsertRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.CreateRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomTypeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.result.RoomTypeResult

class UpsertRoomTypeService(
    private val identity: PropertyIdentity,
    private val create: CreateRoomTypeUseCase,
    private val update: UpdateRoomTypeUseCase,
) : UpsertRoomTypeUseCase {
    override fun execute(command: UpsertRoomTypeCommand): RoomTypeResult =
        propertyContextOperation {
            val actor = identity.current()
            if (command.resourceId == null) {
                create.execute(CreateRoomTypeCommand(actor, command.accommodationId, command.details))
            } else {
                update.execute(UpdateRoomTypeCommand(actor, command.accommodationId, command.resourceId, command.details))
            }
        }
}
