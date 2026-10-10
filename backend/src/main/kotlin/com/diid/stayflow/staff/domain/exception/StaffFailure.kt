package com.diid.stayflow.staff.domain.exception

enum class StaffFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    VERIFICATION_FAILED,
    UNAVAILABLE,
    COOLDOWN,
}

class StaffFailure(
    val code: String,
    val kind: StaffFailureKind,
    override val message: String,
    val params: Map<String, Any> = emptyMap(),
    /** Seconds before the client may retry; sent as `Retry-After` and `params.retryAfterSeconds` on a cooldown. */
    val retryAfterSeconds: Long? = null,
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "STAFF_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw StaffFailure(code, StaffFailureKind.INVALID_INPUT, message, params)

fun missing(): Nothing = throw StaffFailure("STAFF_NOT_FOUND", StaffFailureKind.NOT_FOUND, "Staff resource not found")

fun conflict(
    message: String,
    code: String = "STAFF_CONFLICT",
): Nothing = throw StaffFailure(code, StaffFailureKind.CONFLICT, message)

fun forbidden(): Nothing = throw StaffFailure("STAFF_FORBIDDEN", StaffFailureKind.FORBIDDEN, "Operation is not permitted")
