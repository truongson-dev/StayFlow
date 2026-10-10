package com.diid.stayflow.support.domain.exception

enum class SupportFailureKind {
    INVALID_INPUT,
    PAYLOAD_TOO_LARGE,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class SupportFailure(
    val code: String,
    val kind: SupportFailureKind,
    override val message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "SUPPORT_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw SupportFailure(code, SupportFailureKind.INVALID_INPUT, message, params)

fun payloadTooLarge(
    message: String,
    code: String,
    params: Map<String, Any>,
): Nothing = throw SupportFailure(code, SupportFailureKind.PAYLOAD_TOO_LARGE, message, params)

fun missing(message: String = "Support ticket not found"): Nothing =
    throw SupportFailure("SUPPORT_NOT_FOUND", SupportFailureKind.NOT_FOUND, message)

fun forbidden(): Nothing = throw SupportFailure("SUPPORT_FORBIDDEN", SupportFailureKind.FORBIDDEN, "Operation is not permitted")

fun conflict(
    message: String,
    code: String = "SUPPORT_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw SupportFailure(code, SupportFailureKind.CONFLICT, message, params)

fun captchaFailed(): Nothing =
    throw SupportFailure("SUPPORT_CAPTCHA_FAILED", SupportFailureKind.INVALID_INPUT, "Captcha verification failed")

fun captchaUnavailable(): Nothing =
    throw SupportFailure("SUPPORT_CAPTCHA_UNAVAILABLE", SupportFailureKind.UNAVAILABLE, "Captcha verification is temporarily unavailable")
