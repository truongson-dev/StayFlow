package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind

/** Provider implementation failures remain outside the caller's public contract. */
internal fun <T> financeContext(block: () -> T): T =
    try {
        block()
    } catch (failure: FinanceOperationException) {
        throw failure
    } catch (failure: RuntimeException) {
        throw FinanceOperationException("FINANCE_UNAVAILABLE", FinanceOperationFailureKind.UNAVAILABLE, "Required context is unavailable")
    }
