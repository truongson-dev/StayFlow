package com.diid.stayflow.billing.application.port.outbound

data class PendingServiceEffects(
    val openOrderCodes: List<String>,
    val pendingCashAmount: Long,
)

/** Reads effects not yet posted to this financial account; never locks orders after the account lock. */
fun interface BillingPendingServices {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): PendingServiceEffects
}
