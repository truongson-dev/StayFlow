package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.SyncPmsHotelCommand
import com.diid.stayflow.property.application.result.PmsSyncCounts

interface SyncPmsHotelUseCase {
    fun execute(input: SyncPmsHotelCommand): PmsSyncCounts
}
