package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingInvoiceProtection
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.service.FolioFinancialScopes

/** Both invoice submission and source mutations take this lock before observing the financial scope. */
class FolioInvoiceProtection(
    private val locks: BillingLocks,
    private val invoices: BillingInvoiceProtection,
    private val scopes: FolioFinancialScopes,
) {
    fun lock(
        accommodationId: String,
        folioId: String,
    ) = locks.acquire(accommodationId, "billing:invoice-folio:$folioId")

    fun requireUnchanged(
        state: FolioState,
        nextCharges: List<FolioCharge>,
    ) {
        lock(state.folio.accommodationId, state.folio.id)
        scopes.requireUnchanged(invoices.lockedScopes(state.folio.accommodationId, state.folio.id), state.charges, nextCharges)
    }
}
