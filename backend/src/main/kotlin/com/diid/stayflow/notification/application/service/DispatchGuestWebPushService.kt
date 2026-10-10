package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.port.inbound.DispatchGuestWebPushUseCase
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushDeliveryResult
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSessions
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSettings
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTransportPort
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import java.time.Clock

/** Device then delivery lock serializes acknowledgement/revocation with a bounded HTTP send. */
class DispatchGuestWebPushService(
    private val repository: GuestWebPushRepository,
    private val work: NotificationUnitOfWork,
    private val sessions: GuestWebPushSessions,
    private val targets: GuestWebPushTargets,
    private val secrets: GuestWebPushSecretsPort,
    private val transport: GuestWebPushTransportPort,
    private val settings: GuestWebPushSettings,
    private val clock: Clock,
    private val metrics: PushDeliveryCounter = PushDeliveryCounter.NONE,
) : DispatchGuestWebPushUseCase {
    override fun execute() {
        if (!settings.enabled) return
        val ids = work.execute { repository.dueIds(clock.instant(), 20) }
        ids.forEach { id -> work.execute { dispatch(id) } }
        work.execute { repository.prune(clock.instant()) }
    }

    private fun dispatch(id: String) {
        val candidate = repository.delivery(id) ?: return
        val device = repository.device(candidate.sessionId, true)
        val delivery = repository.delivery(id, true) ?: return
        val now = clock.instant()
        if (delivery.status != "PENDING" || delivery.notBefore.isAfter(now)) return
        if (device == null || !delivery.expiresAt.isAfter(now)) {
            repository.finish(id, "CANCELLED")
            return
        }
        val actor = GuestWebPushActor(device.sessionId, device.accommodationId, device.reservationId)
        if (delivery.accommodationId != actor.accommodationId || delivery.reservationId != actor.reservationId || !sessions.active(actor)) {
            repository.removeDevice(device.sessionId)
            return
        }
        if (targets.read(actor.accommodationId, actor.reservationId, delivery.channelId, delivery.messageId, true) ==
            null
        ) {
            repository.finish(id, "CANCELLED")
            return
        }
        val result =
            try {
                val subscription = secrets.decrypt(device.sealedSubscription, actor.binding())
                // Server-generated UUID only: no body, name, room, credential or navigation URL leaves this server.
                val payload = "{\"type\":\"GUEST_CHAT_MESSAGE\",\"notificationId\":\"${delivery.id}\"}".toByteArray()
                transport.send(subscription, payload)
            } catch (_: Exception) {
                GuestWebPushDeliveryResult.RETRYABLE_FAILURE
            }
        metrics.webPush(result == GuestWebPushDeliveryResult.DELIVERED)
        when (result) {
            GuestWebPushDeliveryResult.DELIVERED -> {
                repository.finish(id, "SENT")
            }

            GuestWebPushDeliveryResult.EXPIRED -> {
                repository.removeDevice(device.sessionId)
            }

            GuestWebPushDeliveryResult.PERMANENT_FAILURE -> {
                repository.finish(id, "FAILED")
            }

            GuestWebPushDeliveryResult.RETRYABLE_FAILURE -> {
                if (delivery.attempts >=
                    3
                ) {
                    repository.finish(id, "FAILED")
                } else {
                    repository.retry(id, now.plusSeconds(15L shl delivery.attempts))
                }
            }
        }
    }
}
