package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReadFinancialInvoiceLocksUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.result.FinancialInvoiceScopeResult
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

class ReadFinancialInvoiceLocksService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
) : ReadFinancialInvoiceLocksUseCase {
    override fun execute(
        accommodationId: String,
        folioId: String,
    ): List<FinancialInvoiceScopeResult> =
        einvoiceOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                invoices
                    .findFinancial(
                        scope.id,
                        folioId,
                    ).filter(EinvoiceRules::protectsFinancialScope)
                    .map { invoice ->
                        FinancialInvoiceScopeResult(EinvoiceRules.coveredChargeIds(invoice))
                    }
            }
        }
}
