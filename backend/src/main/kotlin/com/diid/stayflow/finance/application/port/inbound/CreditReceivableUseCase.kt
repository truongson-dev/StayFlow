package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.CreditReceivableCommand
import com.diid.stayflow.finance.application.result.CreditedReceivableResult

/**
 * System write for billing: a folio refund on account lowers the receivable its payment opened. Only the unsettled
 * part can be credited (`FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING`); `FINANCE_NOT_FOUND` without an active receivable.
 */
fun interface CreditReceivableUseCase {
    fun execute(command: CreditReceivableCommand): CreditedReceivableResult
}
