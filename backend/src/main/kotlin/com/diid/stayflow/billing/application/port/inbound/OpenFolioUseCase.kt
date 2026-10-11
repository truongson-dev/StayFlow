package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/** System write for booking creation: no actor, joins the caller's transaction; idempotent per booking. */
fun interface OpenFolioUseCase {
    fun execute(command: OpenFolioCommand): FolioBalanceResult
}
