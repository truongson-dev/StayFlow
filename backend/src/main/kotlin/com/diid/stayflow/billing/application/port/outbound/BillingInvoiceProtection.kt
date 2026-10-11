package com.diid.stayflow.billing.application.port.outbound

import com.diid.stayflow.billing.domain.model.InvoiceSourceLock

fun interface BillingInvoiceProtection {
    /** Captured source coverage per shared or separate settlement; unknown historical coverage stays explicit. */
    fun lockedScopes(
        accommodationId: String,
        folioId: String,
    ): List<InvoiceSourceLock>
}
