package com.diid.stayflow.einvoice.application.result

enum class EinvoiceOperationFailureKind {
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

/**
 * Public failure of every e-invoice use case; [code] is the client contract (e.g. `EINVOICE_INVALID_TRANSITION`,
 * `EINVOICE_PROVIDER_ERROR` with `params.providerCode`). [retryAfterSeconds] is set for verification cooldowns.
 */
class EinvoiceOperationException(
    val code: String,
    val kind: EinvoiceOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
    val retryAfterSeconds: Long? = null,
) : RuntimeException(message)
