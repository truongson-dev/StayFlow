package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.ChannelMessageEligibility
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.application.port.outbound.PushNotificationDeliveryPolicy
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.model.PushDelivery
import com.diid.stayflow.notification.domain.model.PushDeliveryStatus
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import java.time.Clock
import java.util.UUID

class DispatchPushNotificationsService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val eligibility: PushNotificationEligibility,
    private val transport: AndroidPushTransport,
    private val clock: Clock,
    private val telemetry: RuntimeTelemetry = RuntimeTelemetry { _, _, _ -> },
    private val channelEligibility: ChannelMessageEligibility = ChannelMessageEligibility { _, _, _, _ -> false },
    private val metrics: PushDeliveryCounter = PushDeliveryCounter.NONE,
) : DispatchPushNotificationsUseCase {
    override fun execute() {
        for (audience in NotificationAudience.HOTEL) {
            val repository = repositories.of(audience)
            val due = work.execute { repository.due(clock.instant(), 100) }
            for (id in due) {
                try {
                    dispatch(repository, id)
                } catch (failure: Exception) {
                    telemetry.failed("PUSH_DISPATCH", id, failure.javaClass.simpleName)
                }
            }
        }
    }

    /** Called with the intent locked. Lookup failures leave the intent retryable. */
    private fun refresh(
        repository: PushRepository,
        intent: Notification,
    ): Notification? {
        if (intent.pushStatus != NotificationPushStatus.PENDING) return null
        val policy =
            when (intent.kind) {
                "CHANNEL_MESSAGE" -> {
                    PushNotificationDeliveryPolicy(
                        channelEligibility.eligible(
                            intent.accommodationId,
                            requireNotNull(intent.channelId),
                            requireNotNull(intent.messageId),
                            intent.recipientId,
                        ),
                    )
                }

                // A bottleneck alert, a guest checkout request, a shift-ending warning or a guest QR hand-over has no
                // task or channel to go stale; it stays deliverable until it expires (the warning expires when the shift
                // is due to end, a plan reminder when the plan locks, a debt reminder after a day).
                "PROCESS_BOTTLENECK", "CHECKOUT_REQUESTED", "WORK_SHIFT_ENDING", "GUEST_QR_READY", Notification.SUBSCRIPTION_EXPIRING,
                Notification.DEBT_DUE,
                -> {
                    PushNotificationDeliveryPolicy(true)
                }

                else -> {
                    eligibility.deliveryPolicy(intent.accommodationId, requireNotNull(intent.requestId), intent.recipientId, intent.kind)
                }
            }
        val current = policy.expiresAt?.let(intent::reviseExpiry) ?: intent
        if (!policy.eligible || !current.pending(clock.instant())) {
            repository.update(current.cancel())
            return null
        }
        if (current != intent) repository.update(current)
        return current
    }

    private fun dispatch(
        repository: PushRepository,
        id: String,
    ) {
        work.execute {
            val current = repository.intent(id, true) ?: return@execute null
            if (current.pushStatus != NotificationPushStatus.PENDING || current.nextAttemptAt > clock.instant()) return@execute null
            val refreshed = refresh(repository, current) ?: return@execute null
            // Persist a short claim without holding a DB lock during the provider request.
            repository.update(refreshed.claim(clock.instant()))
            val deliveredDevices = repository.deliveries(id).map { it.deviceId }.toSet()
            repository.devices(current.recipientId, current.accommodationId).forEach { device ->
                if (device.id !in deliveredDevices) {
                    repository.save(
                        PushDelivery.enqueue(
                            UUID.randomUUID().toString(),
                            id,
                            device.id,
                            clock.instant(),
                        ),
                    )
                }
            }
            refreshed
        } ?: return

        val pending = work.execute { repository.deliveries(id).filter { it.status == PushDeliveryStatus.PENDING } }
        for (delivery in pending) {
            val candidate =
                work.execute {
                    val current = repository.intent(id, true) ?: return@execute null
                    if (repository.deliveries(id).none { it.id == delivery.id && it.status == PushDeliveryStatus.PENDING }) {
                        return@execute null
                    }
                    val refreshed = refresh(repository, current) ?: return@execute null
                    refreshed to repository.devices(current.recipientId, current.accommodationId).find { it.id == delivery.deviceId }
                } ?: continue
            val (intent, device) = candidate
            val outcome =
                if (device == null) {
                    PushSendOutcome(false, errorCode = "DEVICE_REVOKED", permanent = true)
                } else {
                    try {
                        transport.send(intent, device)
                    } catch (_: Exception) {
                        PushSendOutcome(false, errorCode = "PROVIDER_UNAVAILABLE")
                    }.also { metrics.fcm(it.success) }
                }
            work.execute {
                // A task deleted during the provider request took its notification and deliveries with it.
                repository.intent(id, true) ?: return@execute
                val updated =
                    if (outcome.success) {
                        delivery.succeeded(outcome.messageId, clock.instant())
                    } else {
                        delivery.failed(outcome.errorCode, outcome.permanent, clock.instant())
                    }
                repository.save(updated)
                if (outcome.invalidToken && device != null) repository.revokeToken(device.id, clock.instant())
            }
        }
        work.execute {
            val current = repository.intent(id, true) ?: return@execute
            if (current.pushStatus != NotificationPushStatus.PENDING) return@execute
            repository.update(current.afterAttempt(repository.deliveries(id), clock.instant()))
        }
    }
}
