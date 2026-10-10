package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.SearchReceivablePartiesQuery
import com.diid.stayflow.finance.application.result.KnownReceivablePartyResult

/**
 * System read for billing: the debtors of the accommodation's standing receivables (VOID ones count for nothing),
 * matched on name ignoring accents and case. No actor check, the caller decides who sees what; joins its transaction.
 */
fun interface SearchReceivablePartiesUseCase {
    fun execute(query: SearchReceivablePartiesQuery): List<KnownReceivablePartyResult>
}
