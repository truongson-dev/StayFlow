package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.CashFactsQuery
import com.diid.stayflow.finance.application.result.CashFactsResult

/** System read for reporting: no actor check; joins the caller's transaction if any. */
fun interface ReadCashFactsUseCase {
    fun execute(query: CashFactsQuery): CashFactsResult
}
