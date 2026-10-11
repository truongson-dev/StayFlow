package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceReceivables
import com.diid.stayflow.finance.application.port.inbound.ReadReceivablePartiesUseCase
import com.diid.stayflow.finance.application.query.ReceivablePartiesQuery

/** Only the debtor's name leaves finance (CO-07). */
class FinanceEinvoiceReceivablesAdapter(
    private val parties: ReadReceivablePartiesUseCase,
) : EinvoiceReceivables {
    override fun parties(
        accommodationId: String,
        debtIds: Set<String>,
    ): List<String> =
        if (debtIds.isEmpty()) {
            emptyList()
        } else {
            einvoiceContext { parties.execute(ReceivablePartiesQuery(accommodationId, debtIds)).map { it.partyName } }
        }
}
