package com.diid.stayflow.booking.domain.exception

enum class ReservationFailureKind {
    INVALID_INPUT,
    NOT_FOUND,
    FORBIDDEN,
    UNAUTHENTICATED,
    CONFLICT,
    UNAVAILABLE,
}

/** [code] is the stable client contract; [params] carry the values a client needs to explain it. */
class ReservationFailure(
    val code: String,
    val kind: ReservationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun reservationInvalid(
    message: String,
    code: String = "RESERVATION_INVALID_INPUT",
): Nothing = throw ReservationFailure(code, ReservationFailureKind.INVALID_INPUT, message)

fun reservationMissing(): Nothing =
    throw ReservationFailure("RESERVATION_NOT_FOUND", ReservationFailureKind.NOT_FOUND, "Reservation or scope not found")

fun reservationConflict(
    message: String,
    code: String = "RESERVATION_CONFLICT",
): Nothing = throw ReservationFailure(code, ReservationFailureKind.CONFLICT, message)
