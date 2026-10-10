package com.diid.stayflow.booking.adapter.inbound.web.request

import java.time.Instant

data class UpdateReservationExpiryRequest(
    val expiresAt: Instant,
)
