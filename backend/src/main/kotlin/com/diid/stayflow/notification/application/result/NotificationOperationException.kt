package com.diid.stayflow.notification.application.result

enum class NotificationOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class NotificationOperationException(
    val code: String,
    val kind: NotificationOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
