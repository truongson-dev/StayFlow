package com.diid.stayflow.notification.adapter.inbound.web.request

data class GuestWebPushKeysRequest(
    val p256dh: String,
    val auth: String,
)

data class GuestWebPushSubscriptionRequest(
    val endpoint: String,
    val keys: GuestWebPushKeysRequest,
    val language: String? = null,
)

data class GuestWebPushAcknowledgementsRequest(
    val messageIds: List<String>,
)
