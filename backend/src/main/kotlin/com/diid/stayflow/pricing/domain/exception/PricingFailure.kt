package com.diid.stayflow.pricing.domain.exception

enum class PricingFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** Stable refinements of invalid quote date/time inputs; owned by Pricing. */
enum class PricingInvalidInputReason {
    CHECK_IN_REQUIRED,
    CHECK_OUT_REQUIRED,
    INVALID_DATE_TIME_FORMAT,
    CHECK_OUT_MUST_BE_AFTER_CHECK_IN,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class PricingFailure(
    val code: String,
    val kind: PricingFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    field: String? = null,
    reason: PricingInvalidInputReason? = null,
): Nothing =
    throw PricingFailure(
        "PRICING_INVALID_INPUT",
        PricingFailureKind.INVALID_INPUT,
        message,
        (field?.let { mapOf("field" to it) } ?: emptyMap()) + reason?.let { mapOf("reason" to it.name) }.orEmpty(),
    )

/** A 400 with its own stable [code], for input that is well-formed but breaks a pricing rule. */
fun rejected(
    code: String,
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw PricingFailure(code, PricingFailureKind.INVALID_INPUT, message, params)

fun missing(
    code: String = "PRICING_NOT_FOUND",
    message: String = "Pricing resource was not found",
): Nothing = throw PricingFailure(code, PricingFailureKind.NOT_FOUND, message)

fun conflict(
    code: String,
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw PricingFailure(code, PricingFailureKind.CONFLICT, message, params)
