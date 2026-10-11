package com.diid.stayflow.communication.adapter.inbound.web.request

data class CreateChannelRequest(
    val name: String,
    val description: String? = null,
    val sortOrder: Int = 0,
)

data class UpdateChannelRequest(
    val name: String,
    val description: String? = null,
    val sortOrder: Int = 0,
)

data class SendMessageRequest(
    val clientMessageId: String,
    val body: String?,
)

data class EditMessageRequest(
    val body: String?,
)
