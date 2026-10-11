package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.command.RegisterGuestWebPushCommand
import com.diid.stayflow.notification.application.port.inbound.GuestWebPushUseCases
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushBinding
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSessions
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSettings
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.result.GuestWebPushConfigResult
import com.diid.stayflow.notification.application.result.GuestWebPushTargetResult
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.model.GuestWebPushDevice
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import java.time.Clock

class GuestWebPushService(
    private val repository: GuestWebPushRepository,
    private val work: NotificationUnitOfWork,
    private val sessions: GuestWebPushSessions,
    private val targets: GuestWebPushTargets,
    private val secrets: GuestWebPushSecretsPort,
    private val settings: GuestWebPushSettings,
    private val subscription: NotificationSubscription,
    private val clock: Clock,
) : GuestWebPushUseCases {
    override fun config(actor: GuestWebPushActor) =
        work.execute {
            requireActiveWithPlan(actor)
            GuestWebPushConfigResult(
                settings.enabled,
                settings.applicationServerKey.takeIf { settings.enabled },
                repository.device(actor.sessionId) != null,
            )
        }

    override fun register(command: RegisterGuestWebPushCommand) =
        work.execute {
            val actor = command.actor
            requireActiveWithPlan(actor)
            notificationRequire(settings.enabled, NotificationFailureKind.UNAVAILABLE, "Guest push is unavailable")
            notificationRequire(
                command.language in setOf("vi", "en", "ko"),
                NotificationFailureKind.INVALID_INPUT,
                "Language is unsupported",
            )
            val subscription = GuestWebPushSubscription(command.endpoint, command.p256dh, command.auth)
            secrets.validate(subscription)
            val sealed = secrets.encrypt(subscription, actor.binding())
            val hash = secrets.fingerprint(subscription)
            repository.saveDevice(
                GuestWebPushDevice(actor.sessionId, actor.accommodationId, actor.reservationId, hash, sealed, command.language),
            )
        }

    /** Stays open without a plan: a guest can always take a device off their stay. */
    override fun remove(actor: GuestWebPushActor) =
        work.execute {
            requireActive(actor)
            repository.removeDevice(actor.sessionId)
        }

    override fun acknowledge(
        actor: GuestWebPushActor,
        messageIds: List<String>,
    ) = work.execute {
        requireActiveWithPlan(actor)
        notificationRequire(
            messageIds.size <= 100 &&
                messageIds.all {
                    it.length in 1..100
                },
            NotificationFailureKind.INVALID_INPUT,
            "At most 100 message IDs are accepted",
        )
        repository.device(actor.sessionId, true)?.let { repository.acknowledge(actor.sessionId, messageIds.toSet(), clock.instant()) }
        Unit
    }

    override fun resolve(
        actor: GuestWebPushActor,
        id: String,
    ): GuestWebPushTargetResult =
        work.execute {
            requireActiveWithPlan(actor)
            val delivery = repository.delivery(id) ?: missing()
            if (delivery.sessionId != actor.sessionId || delivery.accommodationId != actor.accommodationId ||
                delivery.reservationId != actor.reservationId ||
                repository.device(actor.sessionId) == null
            ) {
                missing()
            }
            targets.read(actor.accommodationId, actor.reservationId, delivery.channelId, delivery.messageId, false) ?: missing()
        }

    private fun requireActive(actor: GuestWebPushActor) {
        notificationRequire(sessions.active(actor), NotificationFailureKind.UNAUTHENTICATED, "Guest device session is unavailable")
    }

    /** Using guest push for a stay needs the hotel's plan, like every other guest-facing operation. */
    private fun requireActiveWithPlan(actor: GuestWebPushActor) {
        requireActive(actor)
        subscription.requireAssigned(actor.accommodationId)
    }

    private fun missing(): Nothing =
        throw NotificationFailure("NOTIFICATION_NOT_FOUND", NotificationFailureKind.NOT_FOUND, "Notification is unavailable")
}

internal fun GuestWebPushActor.binding() = GuestWebPushBinding(accommodationId, reservationId, sessionId)
