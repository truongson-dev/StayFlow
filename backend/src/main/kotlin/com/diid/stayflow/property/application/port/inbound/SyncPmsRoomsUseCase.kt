package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.SyncPmsRoomsCommand
import com.diid.stayflow.property.application.result.PmsSyncCounts

interface SyncPmsRoomsUseCase {
    fun execute(input: SyncPmsRoomsCommand): PmsSyncCounts
}
