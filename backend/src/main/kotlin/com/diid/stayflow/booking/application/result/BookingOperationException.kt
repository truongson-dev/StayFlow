package com.diid.stayflow.booking.application.result

enum class BookingOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/**
 * Public failure of every booking use case; [code] is the client contract (e.g. `BOOKING_ROOM_NOT_AVAILABLE`).
 * Failures of the pricing, billing and guest steps a booking write runs keep their own codes (e.g.
 * `PRICING_VOUCHER_EXPIRED`, `BILLING_FOLIO_CLOSED`).
 */
class BookingOperationException(
    val code: String,
    val kind: BookingOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
