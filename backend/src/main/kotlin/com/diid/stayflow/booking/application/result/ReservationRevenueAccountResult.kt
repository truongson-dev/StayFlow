package com.diid.stayflow.booking.application.result

data class ReservationRevenueAccountResult(
    val reservationId: String,
    val status: String,
    val source: String,
    val primaryGuestId: String?,
    val nights: Int,
)
