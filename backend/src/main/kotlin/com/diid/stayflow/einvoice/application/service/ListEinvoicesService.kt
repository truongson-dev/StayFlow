package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ListEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.ListEinvoicesQuery
import com.diid.stayflow.einvoice.application.result.EinvoicePageResult
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository

/** Newest first, optionally one status; `hasNext` comes from fetching one row beyond the page. */
class ListEinvoicesService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
) : ListEinvoicesUseCase {
    override fun execute(query: ListEinvoicesQuery) =
        einvoiceOperation {
            val status =
                query.status?.let { EinvoiceStatus.parse(it) ?: invalidField("status", "status is not an e-invoice status") }
            if (query.page < 0) invalidField("page", "page cannot be negative")
            if (query.size !in 1..MAX_SIZE) invalidField("size", "size must be between 1 and $MAX_SIZE")
            work.execute {
                val scope = access.require(query.accommodationId, EinvoicePermission.INVOICE_READ)
                val rows = invoices.list(scope.id, status, query.page, query.size)
                EinvoicePageResult(ledger.results(rows.take(query.size)), query.page, query.size, rows.size > query.size)
            }
        }

    private companion object {
        const val MAX_SIZE = 100
    }
}
