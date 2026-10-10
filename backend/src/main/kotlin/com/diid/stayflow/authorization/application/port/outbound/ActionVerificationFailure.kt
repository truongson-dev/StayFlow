package com.diid.stayflow.authorization.application.port.outbound

enum class ActionVerificationFailureKind {
    COOLDOWN,
    UNAVAILABLE,
    INVALID_INPUT,
    UNAUTHENTICATED,
}

class ActionVerificationFailure(
    val code: String,
    val kind: ActionVerificationFailureKind,
    val retryAfterSeconds: Long? = null,
) : RuntimeException(code)
