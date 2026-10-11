package com.diid.stayflow.task.domain.exception

enum class TaskFailureKind {
    INVALID_INPUT,
    PAYLOAD_TOO_LARGE,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class TaskFailure(
    val code: String,
    val kind: TaskFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "TASK_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw TaskFailure(code, TaskFailureKind.INVALID_INPUT, message, params)

fun payloadTooLarge(
    message: String,
    code: String,
    params: Map<String, Any>,
): Nothing = throw TaskFailure(code, TaskFailureKind.PAYLOAD_TOO_LARGE, message, params)

fun forbidden(): Nothing = throw TaskFailure("TASK_FORBIDDEN", TaskFailureKind.FORBIDDEN, "Operation is not permitted")

fun missing(): Nothing = throw TaskFailure("TASK_NOT_FOUND", TaskFailureKind.NOT_FOUND, "Task or attachment was not found")

fun conflict(
    message: String,
    code: String = "TASK_CONFLICT",
): Nothing = throw TaskFailure(code, TaskFailureKind.CONFLICT, message)
