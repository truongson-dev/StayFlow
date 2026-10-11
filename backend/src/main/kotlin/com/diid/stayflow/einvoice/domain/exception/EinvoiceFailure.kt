package com.diid.stayflow.einvoice.domain.exception

enum class EinvoiceFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    VERIFICATION_FAILED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    COOLDOWN,
    PROVIDER_ERROR,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class EinvoiceFailure(
    val code: String,
    val kind: EinvoiceFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
    val retryAfterSeconds: Long? = null,
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "EINVOICE_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw EinvoiceFailure(code, EinvoiceFailureKind.INVALID_INPUT, message, params)

/** Invalid request value named by its request field. */
fun invalidField(
    field: String,
    message: String,
): Nothing = invalid(message, params = mapOf("field" to field))

fun invalidAmount(
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = invalid(message, "EINVOICE_INVALID_AMOUNT", params)

fun missing(message: String = "E-invoice resource not found"): Nothing =
    throw EinvoiceFailure("EINVOICE_NOT_FOUND", EinvoiceFailureKind.NOT_FOUND, message)

fun conflict(
    message: String,
    code: String = "EINVOICE_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw EinvoiceFailure(code, EinvoiceFailureKind.CONFLICT, message, params)

fun invalidTransition(
    from: String,
    to: String,
): Nothing = conflict("E-invoice cannot move from $from to $to", "EINVOICE_INVALID_TRANSITION", mapOf("status" to from, "target" to to))

fun outcomeUnknown(): Nothing =
    conflict("The previous MISA submission has an unknown outcome; reconcile before retrying", "EINVOICE_OUTCOME_UNKNOWN")

fun providerNotConfigured(
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = conflict(message, "EINVOICE_PROVIDER_NOT_CONFIGURED", params)

fun providerError(
    providerCode: String,
    message: String,
): Nothing =
    throw EinvoiceFailure(
        "EINVOICE_PROVIDER_ERROR",
        EinvoiceFailureKind.PROVIDER_ERROR,
        message,
        mapOf("providerCode" to providerCode),
    )

fun unavailable(message: String = "E-invoice dependency is unavailable"): Nothing =
    throw EinvoiceFailure("EINVOICE_UNAVAILABLE", EinvoiceFailureKind.UNAVAILABLE, message)
