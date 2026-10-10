package com.diid.stayflow.booking.application.query

import com.diid.stayflow.booking.domain.model.ReservationActor

data class ReadReservationByCodeQuery(
    val actor: ReservationActor,
    val accommodationId: String,
    val code: String,
)
