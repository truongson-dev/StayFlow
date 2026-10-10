package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.FolioAdjustmentCommand
import com.diid.stayflow.billing.application.result.FolioResult

fun interface AdjustFolioByIdUseCase {
    fun execute(command: FolioAdjustmentCommand): FolioResult
}
