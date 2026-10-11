package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.CreateFloorCommand
import com.diid.stayflow.property.application.command.UpdateFloorCommand
import com.diid.stayflow.property.application.command.UpsertFloorCommand
import com.diid.stayflow.property.application.port.inbound.CreateFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertFloorUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.result.FloorResult

class UpsertFloorService(
    private val identity: PropertyIdentity,
    private val create: CreateFloorUseCase,
    private val update: UpdateFloorUseCase,
) : UpsertFloorUseCase {
    override fun execute(command: UpsertFloorCommand): FloorResult =
        propertyContextOperation {
            val actor = identity.current()
            if (command.resourceId == null) {
                create.execute(CreateFloorCommand(actor, command.accommodationId, command.details))
            } else {
                update.execute(UpdateFloorCommand(actor, command.accommodationId, command.resourceId, command.details))
            }
        }
}
