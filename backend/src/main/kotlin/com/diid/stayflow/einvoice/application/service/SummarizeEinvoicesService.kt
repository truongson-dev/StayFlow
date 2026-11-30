package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.SummarizeEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.application.result.EinvoiceSummaryResult
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository

class SummarizeEinvoicesService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val policies: EinvoicePolicies,
) : SummarizeEinvoicesUseCase {
    override fun execute(query: AccommodationEinvoiceQuery) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(query.accommodationId, EinvoicePermission.INVOICE_READ)
                val counts = invoices.countByStatus(scope.id)
                val settings = policies.read(scope.id)
                EinvoiceSummaryResult(
                    counts.values.sum(),
                    EinvoiceStatus.entries.associate { it.name to (counts[it] ?: 0L) },
                    settings.vatEnabled,
                    settings.vatPercent,
                )
            }
        }
}
