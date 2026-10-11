package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import java.time.LocalDate

/** Cash-book date projection under cash-entry read authority; does not initialize or close accounting state. */
fun interface ReadCashBusinessDateUseCase {
    fun execute(query: FinanceScopeQuery): LocalDate
}
