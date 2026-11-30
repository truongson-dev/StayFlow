package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.UpsertRoomCommand
import com.diid.stayflow.property.application.result.RoomResult

/**
 * Creates or updates one Room as the signed-in caller through the same create and update use cases as the catalog
 * screens, so every rule and audit entry is shared; failures leave as PropertyContextException.
 */
fun interface UpsertRoomUseCase {
    fun execute(command: UpsertRoomCommand): RoomResult
}
