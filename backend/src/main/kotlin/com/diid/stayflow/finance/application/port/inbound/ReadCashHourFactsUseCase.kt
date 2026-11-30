package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.CashHourFactsQuery
import com.diid.stayflow.finance.application.result.CashHourFactResult

/** System read for reporting: the lines entered in a span, summed per hour of the accommodation's clock. No actor; joins the caller's transaction. */
fun interface ReadCashHourFactsUseCase {
    fun execute(query: CashHourFactsQuery): List<CashHourFactResult>
}
