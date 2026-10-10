package com.diid.stayflow.booking.domain.model

import java.time.Instant

data class CheckoutConversation(
    val accommodationId: String,
    val reservationId: String,
    val requestedAt: Instant,
    val channelId: String,
    val receptionistStaffId: String,
)
