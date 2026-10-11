package com.diid.stayflow.notification.domain.port.outbound

import com.diid.stayflow.notification.domain.model.GuestWebPushDelivery
import com.diid.stayflow.notification.domain.model.GuestWebPushDevice
import java.time.Instant

interface GuestWebPushRepository {
    fun device(
        sessionId: String,
        lock: Boolean = false,
    ): GuestWebPushDevice?

    fun saveDevice(device: GuestWebPushDevice)

    fun removeDevice(sessionId: String)

    fun devices(
        accommodationId: String,
        reservationId: String,
    ): List<GuestWebPushDevice>

    fun enqueue(delivery: GuestWebPushDelivery)

    fun dueIds(
        now: Instant,
        limit: Int,
    ): List<String>

    fun delivery(
        id: String,
        lock: Boolean = false,
    ): GuestWebPushDelivery?

    fun finish(
        id: String,
        status: String,
    )

    fun retry(
        id: String,
        notBefore: Instant,
    )

    fun acknowledge(
        sessionId: String,
        messageIds: Set<String>,
        now: Instant,
    )

    fun prune(now: Instant)
}
