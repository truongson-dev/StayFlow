package com.diid.stayflow.authorization.domain.exception

enum class AuthorizationFailureKind {
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    INVALID_INPUT,
    CONFLICT,
    VERIFICATION_FAILED,
    UNAVAILABLE,
}

/** [params] carry the values a client needs to explain [code], e.g. `expiresAt` for `SUBSCRIPTION_EXPIRED`. */
class AuthorizationFailure(
    val code: String,
    val kind: AuthorizationFailureKind = AuthorizationFailureKind.FORBIDDEN,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(code)
