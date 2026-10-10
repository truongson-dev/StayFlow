package com.diid.stayflow.booking.application.result

data class StayForBillingResult(
    val id: String,
    val bookingId: String?,
    val code: String?,
    val status: String,
    val source: String,
)
