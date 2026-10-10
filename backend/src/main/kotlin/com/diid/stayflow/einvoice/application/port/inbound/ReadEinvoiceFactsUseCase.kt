package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.query.EinvoiceFactsQuery
import com.diid.stayflow.einvoice.application.result.EinvoiceFactsResult

/**
 * System read for reporting: invoices `ISSUED` by `issued_at` on business dates `[from, to]` (at most 366 days), and
 * the oldest 200 invoices still waiting on MISA (`AWAITING_SIGNATURE` / `PROCESSING`). No actor; joins the caller's
 * transaction.
 */
fun interface ReadEinvoiceFactsUseCase {
    fun execute(query: EinvoiceFactsQuery): EinvoiceFactsResult
}
