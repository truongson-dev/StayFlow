package com.diid.stayflow.finance.domain.model

/**
 * A debtor as the receivables naming it describe it; there is no party record. [remaining] sums what it still owes
 * across those debts, and picking a known party opens a debt of its own rather than adding to any of them.
 */
data class ReceivableParty(
    val name: String,
    val contact: DebtContact,
    val remaining: Long,
)
