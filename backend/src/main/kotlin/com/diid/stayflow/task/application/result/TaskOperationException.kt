package com.diid.stayflow.task.application.result

enum class TaskOperationFailureKind {
    INVALID_INPUT,
    PAYLOAD_TOO_LARGE,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class TaskOperationException(
    val code: String,
    val kind: TaskOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
