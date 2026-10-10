package com.diid.stayflow.booking.application.query

data class ManagedReservationQuery(
    val accommodationId: String,
    val reservationId: String,
)

data class ManagedReservationsQuery(
    val accommodationId: String,
    val inHouse: Boolean = true,
    val offset: Int = 0,
    val limit: Int = 100,
    val checkoutPending: Boolean = false,
)
