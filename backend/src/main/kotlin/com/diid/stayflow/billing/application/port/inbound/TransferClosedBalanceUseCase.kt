package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.TransferClosedBalanceCommand

/** System write for booking closure: no permission, joins the caller's transaction, refuses an external PMS hotel. */
fun interface TransferClosedBalanceUseCase {
    fun execute(command: TransferClosedBalanceCommand)
}
