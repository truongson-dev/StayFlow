package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingInvoiceProtection
import com.diid.stayflow.billing.domain.model.InvoiceSourceLock
import com.diid.stayflow.einvoice.application.port.inbound.ReadFinancialInvoiceLocksUseCase

class EinvoiceBillingProtectionAdapter(
    private val invoices: ReadFinancialInvoiceLocksUseCase,
) : BillingInvoiceProtection {
    override fun lockedScopes(
        accommodationId: String,
        folioId: String,
    ): List<InvoiceSourceLock> =
        billingContext {
            invoices.execute(accommodationId, folioId).map { InvoiceSourceLock(it.coveredChargeIds) }
        }
}
