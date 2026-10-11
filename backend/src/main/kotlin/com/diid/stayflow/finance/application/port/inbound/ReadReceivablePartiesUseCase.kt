package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.ReceivablePartiesQuery
import com.diid.stayflow.finance.application.result.ReceivablePartyResult

/**
 * System read for einvoice (CO-07): the debtor of each requested receivable that still stands (not VOID), as finance
 * holds it now; unknown, void and payable ids are left out. No actor check; joins the caller's transaction if any.
 */
fun interface ReadReceivablePartiesUseCase {
    fun execute(query: ReceivablePartiesQuery): List<ReceivablePartyResult>
}
