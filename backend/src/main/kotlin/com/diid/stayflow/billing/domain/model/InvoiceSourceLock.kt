package com.diid.stayflow.billing.domain.model

/** Null coverage means older invoice lines cannot identify their financial sources reliably. */
data class InvoiceSourceLock(
    val coveredChargeIds: Set<String>?,
)
