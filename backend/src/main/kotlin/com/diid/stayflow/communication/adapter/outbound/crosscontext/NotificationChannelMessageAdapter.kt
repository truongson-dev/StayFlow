package com.diid.stayflow.communication.adapter.outbound.crosscontext
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageNotifications
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.notification.application.command.EnqueueChannelMessageNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueChannelMessageNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException

class NotificationChannelMessageAdapter(
    private val notifications: EnqueueChannelMessageNotificationUseCase,
) : ChannelMessageNotifications {
    override fun enqueue(
        accommodationId: String,
        channelId: String,
        messageId: String,
        senderName: String,
        preview: String,
        recipientStaffIds: Set<String>,
        params: Map<String, Any>,
    ) {
        try {
            notifications.execute(
                EnqueueChannelMessageNotificationCommand(
                    accommodationId,
                    channelId,
                    messageId,
                    senderName,
                    preview,
                    recipientStaffIds,
                    params,
                ),
            )
        } catch (failure: NotificationOperationException) {
            throw CommunicationFailure(
                "COMMUNICATION_NOTIFICATION_${failure.kind.name}",
                CommunicationFailureKind.valueOf(failure.kind.name),
                "Channel notification could not be recorded",
            )
        }
    }
}
