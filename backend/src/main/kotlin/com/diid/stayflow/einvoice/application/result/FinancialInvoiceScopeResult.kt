package com.diid.stayflow.einvoice.application.result

/** Coverage comes from the invoice's captured line references, never reconstructed booking history. */
data class FinancialInvoiceScopeResult(
    val coveredChargeIds: Set<String>?,
)
