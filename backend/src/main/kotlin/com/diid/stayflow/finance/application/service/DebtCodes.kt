package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

/** `CN<YY>-<NNNN>`: max + 1 within the business year, generated under the accommodation's code lock. */
class DebtCodes(
    private val locks: FinanceLocks,
    private val debts: DebtRepository,
) {
    fun next(scope: FinanceScope): String {
        locks.acquire(scope.id, "finance:code:$PREFIX")
        val prefix = "%s%02d-".format(PREFIX, scope.today.year % 100)
        val sequence = (debts.lastCodeSequence(scope.id, prefix) ?: 0) + 1
        return prefix + "%04d".format(sequence)
    }

    private companion object {
        const val PREFIX = "CN"
    }
}
