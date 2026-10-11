package com.diid.stayflow.notification.application.result
import java.time.Instant

data class PushDeviceResult(
    val id: String,
    val deviceId: String,
    val active: Boolean,
    val language: String,
)
