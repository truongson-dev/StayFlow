package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.SubscribeNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.PulseNotificationStreamsUseCase
import com.diid.stayflow.notification.application.port.inbound.SubscribeNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSubscribers
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.result.NotificationStreamEvent

class NotificationStreamService(
    private val identity: NotificationIdentity,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
    private val subscribers: NotificationStreamSubscribers,
) : SubscribeNotificationStreamUseCase,
    PulseNotificationStreamsUseCase {
    override fun execute(
        command: SubscribeNotificationStreamCommand,
        sink: NotificationStreamSink,
    ) {
        try {
            val recipient = authorize(command)
            subscribers.register(
                command.accommodationId,
                recipient,
                object : NotificationStreamSink by sink {
                    override fun send(event: NotificationStreamEvent) {
                        check(authorize(command) == recipient) { "Stream identity changed" }
                        sink.send(event)
                    }
                },
            )
        } catch (failure: Exception) {
            try {
                sink.close()
            } catch (_: Exception) {
            }
            throw failure
        }
    }

    override fun execute() = subscribers.refreshAll()

    private fun authorize(command: SubscribeNotificationStreamCommand) =
        boundary.execute {
            val actor = identity.authenticate(command.token)
            work.execute { access.require(actor, command.accommodationId) }
        }
}
