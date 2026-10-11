package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.SubscribeAdminNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.SubscribeAdminNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSubscribers
import com.diid.stayflow.notification.application.result.NotificationStreamEvent

/** Admin console stream: every send re-authenticates the token, so a deactivated Admin stops receiving. */
class AdminNotificationStreamService(
    private val identity: NotificationIdentity,
    private val access: NotificationAccess,
    private val boundary: NotificationBoundary,
    private val subscribers: NotificationStreamSubscribers,
) : SubscribeAdminNotificationStreamUseCase {
    override fun execute(
        command: SubscribeAdminNotificationStreamCommand,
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

    private fun authorize(command: SubscribeAdminNotificationStreamCommand) =
        boundary.execute { access.requireAdmin(identity.authenticate(command.token, command.viaAdminNetwork)) }
}
