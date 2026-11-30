package com.diid.stayflow.notification.domain.exception

enum class NotificationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class NotificationFailure(
    val code: String,
    val kind: NotificationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun notificationRequire(
    condition: Boolean,
    kind: NotificationFailureKind,
    message: String,
    code: String = "NOTIFICATION_${kind.name}",
    params: Map<String, Any> = emptyMap(),
) {
    if (!condition) throw NotificationFailure(code, kind, message, params)
}
