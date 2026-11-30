package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.CreateRoomCommand
import com.diid.stayflow.property.application.command.UpdateRoomCommand
import com.diid.stayflow.property.application.command.UpsertRoomCommand
import com.diid.stayflow.property.application.port.inbound.CreateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.result.RoomResult

class UpsertRoomService(
    private val identity: PropertyIdentity,
    private val create: CreateRoomUseCase,
    private val update: UpdateRoomUseCase,
) : UpsertRoomUseCase {
    override fun execute(command: UpsertRoomCommand): RoomResult =
        propertyContextOperation {
            val actor = identity.current()
            if (command.resourceId == null) {
                create.execute(CreateRoomCommand(actor, command.accommodationId, command.details))
            } else {
                update.execute(UpdateRoomCommand(actor, command.accommodationId, command.resourceId, command.details))
            }
        }
}
