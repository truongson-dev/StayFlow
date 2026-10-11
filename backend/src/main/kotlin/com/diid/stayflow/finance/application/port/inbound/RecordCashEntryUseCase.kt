package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.result.RecordedCashEntryResult

/**
 * System write for billing and inventory: no actor check, joins the caller's transaction and runs the shift gate.
 * Throws FinanceOperationException (`FINANCE_SHIFT_REQUIRED`, `FINANCE_SHIFT_OVERDUE`, `FINANCE_PMS_MODE_EXTERNAL`, ...).
 */
fun interface RecordCashEntryUseCase {
    fun execute(command: RecordCashEntryCommand): RecordedCashEntryResult
}
