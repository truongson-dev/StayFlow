package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.result.FinancialInvoiceScopeResult

fun interface ReadFinancialInvoiceLocksUseCase {
    /** Transaction-local read of submitted/issued source coverage, without changing invoice or ledger. */
    fun execute(
        accommodationId: String,
        folioId: String,
    ): List<FinancialInvoiceScopeResult>
}
