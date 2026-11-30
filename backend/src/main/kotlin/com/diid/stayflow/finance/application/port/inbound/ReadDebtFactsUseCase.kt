package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.DebtFactsResult

/** System read for reporting: no actor check; joins the caller's transaction if any. */
fun interface ReadDebtFactsUseCase {
    fun execute(query: FinanceScopeQuery): DebtFactsResult
}
