package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.SubscribeAgencyNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.SubscribeAgencyNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSubscribers
import com.diid.stayflow.notification.application.result.NotificationStreamEvent

/** Agency console stream: every send re-authenticates the token, so a deactivated Agency stops receiving. */
class AgencyNotificationStreamService(
    private val identity: NotificationIdentity,
    private val access: NotificationAccess,
    private val boundary: NotificationBoundary,
    private val subscribers: NotificationStreamSubscribers,
) : SubscribeAgencyNotificationStreamUseCase {
    override fun execute(
        command: SubscribeAgencyNotificationStreamCommand,
        sink: NotificationStreamSink,
    ) {
        try {
            val recipient = authorize(command)
            subscribers.register(
                null,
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

    private fun authorize(command: SubscribeAgencyNotificationStreamCommand) =
        boundary.execute { access.requireAgency(identity.authenticate(command.token)) }
}
