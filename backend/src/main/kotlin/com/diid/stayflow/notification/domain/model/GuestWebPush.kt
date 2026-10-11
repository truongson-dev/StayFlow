package com.diid.stayflow.notification.domain.model

import java.time.Instant

data class GuestWebPushDevice(
    val sessionId: String,
    val accommodationId: String,
    val reservationId: String,
    val endpointHash: String,
    val sealedSubscription: String,
    val language: String,
)

data class GuestWebPushDelivery(
    val id: String,
    val sessionId: String,
    val accommodationId: String,
    val reservationId: String,
    val channelId: String,
    val messageId: String,
    val createdAt: Instant,
    val notBefore: Instant,
    val expiresAt: Instant,
    val attempts: Int = 0,
    val status: String = "PENDING",
)
