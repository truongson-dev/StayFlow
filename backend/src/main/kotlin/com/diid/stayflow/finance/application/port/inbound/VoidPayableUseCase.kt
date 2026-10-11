package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.VoidPayableCommand
import com.diid.stayflow.finance.application.result.VoidedPayableResult

/**
 * System write for inventory: voids the document's active payable while nothing is settled.
 * Throws `FINANCE_DEBT_HAS_SETTLEMENT` once any amount is settled, so the document void must be refused.
 */
fun interface VoidPayableUseCase {
    fun execute(command: VoidPayableCommand): VoidedPayableResult
}
