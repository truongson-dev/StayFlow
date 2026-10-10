package com.diid.stayflow.booking.application.result

import java.time.Instant

/** Commercial state of one booking as other contexts need it; `status` is one of the contract 03 §1 statuses. */
data class BookingForBillingResult(
    val id: String,
    val accommodationId: String,
    val code: String,
    val status: String,
    val bookerGuestId: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val cancelledAt: Instant?,
    /** The booking source (`DIRECT`, `AGODA`, `BOOKING_COM`, ...). */
    val source: String,
)
