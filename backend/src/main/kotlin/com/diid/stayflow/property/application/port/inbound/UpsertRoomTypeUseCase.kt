package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.UpsertRoomTypeCommand
import com.diid.stayflow.property.application.result.RoomTypeResult

/**
 * Creates or updates one RoomType as the signed-in caller through the same create and update use cases as the catalog
 * screens, so every rule and audit entry is shared; failures leave as PropertyContextException.
 */
fun interface UpsertRoomTypeUseCase {
    fun execute(command: UpsertRoomTypeCommand): RoomTypeResult
}
