package com.diid.stayflow.notification.application.command

data class GuestWebPushActor(
    val sessionId: String,
    val accommodationId: String,
    val reservationId: String,
)

data class RegisterGuestWebPushCommand(
    val actor: GuestWebPushActor,
    val endpoint: String,
    val p256dh: String,
    val auth: String,
    val language: String = "vi",
)
