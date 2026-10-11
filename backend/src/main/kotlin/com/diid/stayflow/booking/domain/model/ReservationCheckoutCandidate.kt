package com.diid.stayflow.booking.domain.model
import java.time.Instant

data class ReservationCheckoutCandidate(
    val id: String,
    val accommodationId: String,
    val expiresAt: Instant,
)
