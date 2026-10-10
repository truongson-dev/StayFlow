package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.command.ReverseOwnedCashEntryCommand
import com.diid.stayflow.finance.application.result.ReversedCashEntryResult

/**
 * System write for the owner of a cash line (billing payment, inventory walk-in order): voids it and appends the
 * reversal in the current shift. `FINANCE_NOT_FOUND` without such a line, `FINANCE_ENTRY_ALREADY_VOID` when repeated.
 */
fun interface ReverseOwnedCashEntryUseCase {
    fun execute(command: ReverseOwnedCashEntryCommand): ReversedCashEntryResult
}
