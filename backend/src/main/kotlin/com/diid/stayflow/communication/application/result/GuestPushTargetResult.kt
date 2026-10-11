package com.diid.stayflow.communication.application.result

/** Opaque navigation identifiers only; never expose message content in notification payloads. */
data class GuestPushTargetResult(
    val taskId: String?,
    val checkoutReservationId: String?,
    val channelId: String,
    val messageId: String,
)
