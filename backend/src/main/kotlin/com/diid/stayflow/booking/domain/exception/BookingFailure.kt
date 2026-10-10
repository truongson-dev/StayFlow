package com.diid.stayflow.booking.domain.exception

enum class BookingFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** Stable reasons refining BOOKING_INVALID_INPUT without changing its code or rejected field. */
enum class BookingInvalidInputReason {
    CHECK_IN_REQUIRED,
    CHECK_OUT_REQUIRED,
    INVALID_DATE_TIME_FORMAT,
    CHECK_OUT_MUST_BE_AFTER_CHECK_IN,
    CHECK_OUT_MUST_BE_IN_FUTURE,
    DAY_RATE_REQUIRES_LATER_DATE,
    IN_HOUSE_STAY_CAN_ONLY_EXTEND,
    STAY_DURATION_LIMIT_EXCEEDED,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class BookingFailure(
    val code: String,
    val kind: BookingFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(
    message: String,
    code: String = "BOOKING_INVALID_INPUT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw BookingFailure(code, BookingFailureKind.INVALID_INPUT, message, params)

/** Invalid request value named by its request field, e.g. `rooms[1].roomId`. */
fun invalidField(
    field: String,
    message: String,
    reason: BookingInvalidInputReason? = null,
): Nothing = invalid(message, params = mapOf("field" to field) + reason?.let { mapOf("reason" to it.name) }.orEmpty())

fun missing(message: String = "Booking not found"): Nothing =
    throw BookingFailure("BOOKING_NOT_FOUND", BookingFailureKind.NOT_FOUND, message)

fun forbidden(message: String = "Operation is not permitted"): Nothing =
    throw BookingFailure("BOOKING_FORBIDDEN", BookingFailureKind.FORBIDDEN, message)

fun conflict(
    message: String,
    code: String = "BOOKING_CONFLICT",
    params: Map<String, Any> = emptyMap(),
): Nothing = throw BookingFailure(code, BookingFailureKind.CONFLICT, message, params)
