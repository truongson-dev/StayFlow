package com.diid.stayflow.booking.domain.model

import java.time.Instant

data class ReservationActivationCandidate(
    val id: String,
    val roomId: String,
    val startsAt: Instant,
)
