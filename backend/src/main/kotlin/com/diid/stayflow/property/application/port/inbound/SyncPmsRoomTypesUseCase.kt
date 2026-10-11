package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.SyncPmsRoomTypesCommand
import com.diid.stayflow.property.application.result.PmsSyncCounts

interface SyncPmsRoomTypesUseCase {
    fun execute(input: SyncPmsRoomTypesCommand): PmsSyncCounts
}
