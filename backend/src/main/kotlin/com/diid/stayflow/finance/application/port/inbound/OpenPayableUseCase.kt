package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.OpenPayableCommand
import com.diid.stayflow.finance.application.result.OpenedPayableResult

/** System write for inventory: opens an AP debt for a posted document; `FINANCE_CONFLICT` if one is already active. */
fun interface OpenPayableUseCase {
    fun execute(command: OpenPayableCommand): OpenedPayableResult
}
