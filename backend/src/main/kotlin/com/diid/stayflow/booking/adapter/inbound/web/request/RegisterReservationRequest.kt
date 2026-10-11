package com.diid.stayflow.booking.adapter.inbound.web.request

import java.time.Instant

data class RegisterReservationRequest(
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
)
