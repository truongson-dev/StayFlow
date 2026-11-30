package com.diid.stayflow.notification.domain.port.outbound
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.PushDelivery
import com.diid.stayflow.notification.domain.model.PushDevice
import java.time.Instant

/** One store per audience; an Owner store never holds task or channel notifications. */
fun interface PushRepositories {
    fun of(audience: NotificationAudience): PushRepository
}

interface PushRepository {
    /** [keepLanguage] leaves an existing device's stored language unchanged when the client did not choose one. */
    fun register(
        device: PushDevice,
        keepLanguage: Boolean = false,
    ): PushDevice

    fun revoke(
        recipientId: String,
        accommodationId: String,
        deviceId: String,
        now: Instant,
    )

    fun revokeToken(
        id: String,
        now: Instant,
    )

    fun devices(
        recipientId: String,
        accommodationId: String,
    ): List<PushDevice>

    fun enqueue(intent: Notification)

    fun cancel(
        accommodationId: String,
        requestId: String,
        kinds: Set<String>,
        now: Instant,
    )

    fun due(
        now: Instant,
        limit: Int,
    ): List<String>

    fun intent(
        id: String,
        lock: Boolean = false,
    ): Notification?

    fun update(intent: Notification)

    fun deliveries(notificationId: String): List<PushDelivery>

    fun save(delivery: PushDelivery)
}
