package com.diid.stayflow.billing.application.port.outbound

/** Confirms a HOLD that received a payment; false when the hold has already expired. */
fun interface BillingHolds {
    fun confirmPaid(
        accommodationId: String,
        bookingId: String,
    ): Boolean
}
