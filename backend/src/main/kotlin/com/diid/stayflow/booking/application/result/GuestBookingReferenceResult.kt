package com.diid.stayflow.booking.application.result

import java.time.Instant

/**
 * One booking that references a guest, as Guest retention needs it. `open` is HOLD, CONFIRMED or CHECKED_IN;
 * `closedAt` is when a closed booking checked out, was cancelled or became a no-show; `reinstatableUntil` is when the
 * business date of a no-show closes, the last moment the desk can bring that booking back.
 */
data class GuestBookingReferenceResult(
    val bookingId: String,
    val bookerGuestId: String,
    val open: Boolean,
    val checkOutAt: Instant,
    val closedAt: Instant?,
    val reinstatableUntil: Instant? = null,
)
