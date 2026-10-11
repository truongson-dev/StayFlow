package com.diid.stayflow.configuration.domain.exception

enum class ConfigurationFailureKind {
    INVALID_INPUT,
    NOT_FOUND,
    CONFLICT,
    FORBIDDEN,
    UNAUTHENTICATED,
    VERIFICATION_FAILED,
    UNAVAILABLE,
    COOLDOWN,
}

class ConfigurationFailure(
    val code: String,
    val kind: ConfigurationFailureKind,
    message: String,
    val retryAfterSeconds: Long? = null,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "CONFIGURATION_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw ConfigurationFailure(code, ConfigurationFailureKind.INVALID_INPUT, message, params = params)

fun conflict(
    message: String,
    code: String = "CONFIGURATION_CONFLICT",
): Nothing = throw ConfigurationFailure(code, ConfigurationFailureKind.CONFLICT, message)

fun missing(): Nothing =
    throw ConfigurationFailure("CONFIGURATION_NOT_FOUND", ConfigurationFailureKind.NOT_FOUND, "Configuration resource not found")
