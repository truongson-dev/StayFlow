package com.diid.stayflow.booking.adapter.inbound.web.response

data class CheckoutChatResponse(
    val channelId: String,
    val receptionist: CheckoutReceptionistResponse,
    val readOnly: Boolean,
)

data class CheckoutReceptionistResponse(
    val id: String,
    val name: String,
)
