package com.diid.stayflow.finance.domain.exception

enum class FinanceFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class FinanceFailure(
    val code: String,
    val kind: FinanceFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "FINANCE_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw FinanceFailure(code, FinanceFailureKind.INVALID_INPUT, message, params)

/** Invalid request value named by its request field. */
fun invalidField(
    field: String,
    message: String,
): Nothing = invalid(message, params = mapOf("field" to field))

fun missing(message: String = "Finance resource not found"): Nothing =
    throw FinanceFailure("FINANCE_NOT_FOUND", FinanceFailureKind.NOT_FOUND, message)

fun conflict(
    message: String,
    code: String = "FINANCE_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw FinanceFailure(code, FinanceFailureKind.CONFLICT, message, params)
