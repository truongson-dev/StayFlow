package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.ReceivableBalancesQuery
import com.diid.stayflow.finance.application.result.ReceivableBalanceResult

/** Remaining creditable amounts by source ID, locked in the caller's financial transaction. */
fun interface ReadReceivableBalancesUseCase {
    fun execute(query: ReceivableBalancesQuery): Map<String, ReceivableBalanceResult>
}
