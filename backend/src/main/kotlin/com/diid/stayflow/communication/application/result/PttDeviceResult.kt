package com.diid.stayflow.communication.application.result

import java.time.Instant

data class PttDeviceResult(
    val channelUuid: String,
    val expiresAt: Instant,
)
