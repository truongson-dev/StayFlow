package com.diid.stayflow.billing.domain.exception

enum class BillingFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class BillingFailure(
    val code: String,
    val kind: BillingFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "BILLING_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw BillingFailure(code, BillingFailureKind.INVALID_INPUT, message, params)

/** Invalid request value named by its request field. */
fun invalidField(
    field: String,
    message: String,
): Nothing = invalid(message, params = mapOf("field" to field))

fun missing(message: String = "Billing resource not found"): Nothing =
    throw BillingFailure("BILLING_NOT_FOUND", BillingFailureKind.NOT_FOUND, message)

fun conflict(
    message: String,
    code: String = "BILLING_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw BillingFailure(code, BillingFailureKind.CONFLICT, message, params)
