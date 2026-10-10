package com.diid.stayflow.property.domain.exception

enum class PropertyFailureKind {
    INVALID_INPUT,
    NOT_FOUND,
    CONFLICT,
    FORBIDDEN,
    UNAUTHENTICATED,
    VERIFICATION_FAILED,
    UNAVAILABLE,
    COOLDOWN,
}

class PropertyFailure(
    val code: String,
    val kind: PropertyFailureKind,
    message: String,
    val retryAfterSeconds: Long? = null,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "PROPERTY_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw PropertyFailure(code, PropertyFailureKind.INVALID_INPUT, message, params = params)

fun missing(): Nothing = throw PropertyFailure("PROPERTY_NOT_FOUND", PropertyFailureKind.NOT_FOUND, "Property resource not found")

fun conflict(
    message: String,
    code: String = "PROPERTY_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw PropertyFailure(code, PropertyFailureKind.CONFLICT, message, params = params)

fun forbidden(): Nothing = throw PropertyFailure("PROPERTY_FORBIDDEN", PropertyFailureKind.FORBIDDEN, "Operation is not permitted")
