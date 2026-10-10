package com.diid.stayflow.finance.application.result

enum class FinanceOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** Public failure of every finance use case; [code] is the client contract (e.g. `FINANCE_SHIFT_REQUIRED`). */
class FinanceOperationException(
    val code: String,
    val kind: FinanceOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
