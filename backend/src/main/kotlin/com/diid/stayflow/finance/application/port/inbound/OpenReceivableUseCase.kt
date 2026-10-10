package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.OpenReceivableCommand
import com.diid.stayflow.finance.application.result.OpenedReceivableResult

/**
 * System write for billing: opens an AR debt linked to the booking for a folio payment on account. It writes no cash
 * line and runs no shift gate: nothing reaches a drawer until the debt is settled. `FINANCE_CONFLICT` if the source
 * already has an active debt.
 */
fun interface OpenReceivableUseCase {
    fun execute(command: OpenReceivableCommand): OpenedReceivableResult
}
