package com.diid.stayflow.einvoice.application.port.outbound

import java.time.Instant

/** Read-only projection of `einvoices` for reporting, always filtered by accommodation. */
interface EinvoiceFactsReader {
    /** `ISSUED` invoices with `from ≤ issued_at < to`, oldest first. */
    fun issued(
        accommodationId: String,
        from: Instant,
        to: Instant,
    ): List<IssuedEinvoiceFact>

    fun countPending(
        accommodationId: String,
        statuses: Set<String>,
        before: Instant?,
    ): Long

    /** Invoices in [statuses], least recently changed first. */
    fun pending(
        accommodationId: String,
        statuses: Set<String>,
        limit: Int,
        before: Instant? = null,
    ): List<PendingEinvoiceFact>
}

data class IssuedEinvoiceFact(
    val id: String,
    val issuedAt: Instant,
    val invoiceNo: String?,
    val buyerName: String,
    val baseAmount: Long,
    val vatPercent: Int,
    val vatAmount: Long,
    val total: Long,
)

data class PendingEinvoiceFact(
    val id: String,
    val code: String,
    val status: String,
    val since: Instant,
)
