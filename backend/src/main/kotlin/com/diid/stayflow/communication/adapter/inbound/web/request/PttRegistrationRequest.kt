package com.diid.stayflow.communication.adapter.inbound.web.request

data class PttRegistrationRequest(
    val channelUuid: String,
    val token: String,
)
