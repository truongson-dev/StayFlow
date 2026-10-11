package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceFactsUseCase
import com.diid.stayflow.einvoice.application.query.EinvoiceFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingEinvoices
import com.diid.stayflow.reporting.domain.model.InvoiceFacts
import com.diid.stayflow.reporting.domain.model.IssuedInvoiceFact
import com.diid.stayflow.reporting.domain.model.PendingInvoiceFact
import java.time.Instant
import java.time.LocalDate

class EinvoiceReportingAdapter(
    private val facts: ReadEinvoiceFactsUseCase,
) : ReportingEinvoices {
    override fun invoices(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        pendingBefore: Instant?,
    ): InvoiceFacts =
        reportingContext {
            val result = facts.execute(EinvoiceFactsQuery(accommodationId, from, to, pendingBefore))
            InvoiceFacts(
                result.issued.map {
                    IssuedInvoiceFact(it.issuedOn, it.invoiceNo, it.buyerName, it.baseAmount, it.vatPercent, it.vatAmount, it.total)
                },
                result.pending.map { PendingInvoiceFact(it.id, it.code, it.status, it.since) },
                result.pendingTotal,
            )
        }
}
