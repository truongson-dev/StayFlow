package com.diid.stayflow.communication.domain.port.outbound

import com.diid.stayflow.communication.domain.model.PttDevice
import java.time.Instant

interface PttDeviceRepository {
    fun save(device: PttDevice)

    fun revoke(
        scope: String,
        staffId: String,
        deviceId: String,
        now: Instant,
    )

    fun acknowledge(
        scope: String,
        channelId: String,
        staffId: String,
        deviceId: String,
        wakeId: String,
        now: Instant,
    )

    fun ready(
        scope: String,
        channelId: String,
        wakeId: String,
    ): Set<String>

    fun active(
        scope: String,
        channelId: String,
        now: Instant,
    ): List<PttDevice>
}
