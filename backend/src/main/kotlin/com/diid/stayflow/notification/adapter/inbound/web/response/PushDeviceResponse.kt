package com.diid.stayflow.notification.adapter.inbound.web.response

data class PushDeviceResponse(
    val id: String,
    val deviceId: String,
    val active: Boolean,
    val language: String,
)
