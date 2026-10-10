package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/**
 * System write for check-out: under the folio lock closes it at `balance = 0` and otherwise leaves it open; either
 * way answers the balance it saw, so the caller decides on the locked figures. A repeat is a no-op.
 */
fun interface CloseFolioUseCase {
    fun execute(command: CloseFolioCommand): FolioBalanceResult
}
