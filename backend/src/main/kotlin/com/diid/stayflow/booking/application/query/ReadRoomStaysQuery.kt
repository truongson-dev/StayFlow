package com.diid.stayflow.booking.application.query

import com.diid.stayflow.booking.domain.model.ReservationActor

data class ReadRoomStaysQuery(
    val actor: ReservationActor,
    val accommodationId: String,
    val roomIds: List<String>,
)
