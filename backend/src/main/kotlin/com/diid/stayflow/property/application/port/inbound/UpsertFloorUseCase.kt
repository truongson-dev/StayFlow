package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.UpsertFloorCommand
import com.diid.stayflow.property.application.result.FloorResult

/**
 * Creates or updates one Floor as the signed-in caller through the same create and update use cases as the catalog
 * screens, so every rule and audit entry is shared; failures leave as PropertyContextException.
 */
fun interface UpsertFloorUseCase {
    fun execute(command: UpsertFloorCommand): FloorResult
}
