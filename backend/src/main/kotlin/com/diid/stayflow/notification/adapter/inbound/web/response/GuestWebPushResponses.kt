package com.diid.stayflow.notification.adapter.inbound.web.response

data class GuestWebPushConfigResponse(
    val enabled: Boolean,
    val applicationServerKey: String?,
    val subscribed: Boolean,
)

data class GuestWebPushTargetResponse(
    val taskId: String?,
    val checkoutReservationId: String?,
    val channelId: String,
    val messageId: String,
)
