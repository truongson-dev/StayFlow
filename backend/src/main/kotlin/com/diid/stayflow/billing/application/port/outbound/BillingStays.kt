package com.diid.stayflow.billing.application.port.outbound

data class BillingStay(
    val id: String,
    val bookingId: String?,
    val code: String?,
    val status: String,
    val channel: String?,
)

fun interface BillingStays {
    fun find(
        accommodationId: String,
        reservationId: String,
    ): BillingStay?
}
