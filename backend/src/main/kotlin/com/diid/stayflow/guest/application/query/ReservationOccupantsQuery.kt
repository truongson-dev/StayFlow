package com.diid.stayflow.guest.application.query

data class ReservationOccupantsQuery(
    val accommodationId: String,
    val reservationIds: Set<String>,
    val includeNames: Boolean = false,
)
