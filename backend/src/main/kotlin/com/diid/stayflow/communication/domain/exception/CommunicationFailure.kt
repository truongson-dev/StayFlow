package com.diid.stayflow.communication.domain.exception

enum class CommunicationFailureKind {
    INVALID_INPUT,
    PAYLOAD_TOO_LARGE,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class CommunicationFailure(
    val code: String,
    val kind: CommunicationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun communicationRequire(
    condition: Boolean,
    kind: CommunicationFailureKind,
    message: String,
    code: String = "COMMUNICATION_${kind.name}",
    params: Map<String, Any> = emptyMap(),
) {
    if (!condition) throw CommunicationFailure(code, kind, message, params)
}
