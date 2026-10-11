package com.diid.stayflow.communication.adapter.inbound.web.response

import java.time.Instant

data class PttDeviceResponse(
    val channelUuid: String,
    val expiresAt: Instant,
)
