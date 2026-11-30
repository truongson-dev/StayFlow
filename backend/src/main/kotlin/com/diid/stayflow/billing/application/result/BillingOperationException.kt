package com.diid.stayflow.billing.application.result

enum class BillingOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/**
 * Public failure of every billing use case; [code] is the client contract (e.g. `BILLING_FOLIO_CLOSED`).
 * Shift-gate failures of finance keep their own codes (`FINANCE_SHIFT_REQUIRED`, `FINANCE_SHIFT_OVERDUE`).
 */
class BillingOperationException(
    val code: String,
    val kind: BillingOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
