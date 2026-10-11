package com.diid.stayflow.guest.domain.exception

enum class GuestFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    GONE,
    UNAVAILABLE,
}

class GuestFailure(
    val code: String,
    val kind: GuestFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalidGuestInput(
    field: String,
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw GuestFailure("GUEST_INVALID_INPUT", GuestFailureKind.INVALID_INPUT, message, mapOf("field" to field) + params)

fun guestNotFound(): Nothing = throw GuestFailure("GUEST_NOT_FOUND", GuestFailureKind.NOT_FOUND, "Guest resource not found")

fun guestConflict(
    code: String,
    message: String,
    params: Map<String, Any> = emptyMap(),
): Nothing = throw GuestFailure(code, GuestFailureKind.CONFLICT, message, params)

fun checkinGroupClosed(): Nothing = guestConflict("GUEST_CHECKIN_GROUP_CLOSED", "The check-in group is closed")
