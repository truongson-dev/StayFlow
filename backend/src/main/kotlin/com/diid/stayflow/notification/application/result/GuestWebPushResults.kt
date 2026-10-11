package com.diid.stayflow.notification.application.result

data class GuestWebPushConfigResult(
    val enabled: Boolean,
    val applicationServerKey: String?,
    val subscribed: Boolean,
)

data class GuestWebPushTargetResult(
    val taskId: String?,
    val checkoutReservationId: String?,
    val channelId: String,
    val messageId: String,
)
