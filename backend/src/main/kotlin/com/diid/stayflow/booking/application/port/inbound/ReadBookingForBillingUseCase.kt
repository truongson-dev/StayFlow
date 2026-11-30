package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BookingForBillingResult

/**
 * System read for billing, einvoice and inventory: no actor, joins the caller's transaction.
 * Returns null when the booking does not exist in [accommodationId].
 */
fun interface ReadBookingForBillingUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): BookingForBillingResult?
}
