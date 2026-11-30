package com.diid.stayflow.booking.application.query

data class ReservationRevenueAccountsQuery(
    val accommodationId: String,
    val reservationIds: Set<String>,
)
