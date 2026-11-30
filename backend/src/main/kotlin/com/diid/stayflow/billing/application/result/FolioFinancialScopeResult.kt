package com.diid.stayflow.billing.application.result

/** Captured source lines of one folio. Source ids are retained, never copied into the ledger. */
data class FolioFinancialScopeResult(
    val folioId: String,
    val bookingId: String?,
    val total: Long,
    val paid: Long,
    val charges: List<FolioChargeResult>,
    val transferDebtIds: Set<String>,
    val checkoutComplete: Boolean,
)
