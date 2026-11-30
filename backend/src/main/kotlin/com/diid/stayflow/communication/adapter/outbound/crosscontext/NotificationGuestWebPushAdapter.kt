package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.GuestChannelMessageNotifications
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestWebPushUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException

class NotificationGuestWebPushAdapter(
    private val notifications: EnqueueGuestWebPushUseCase,
) : GuestChannelMessageNotifications {
    override fun enqueue(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
    ) {
        try {
            notifications.execute(accommodationId, reservationId, channelId, messageId)
        } catch (failure: NotificationOperationException) {
            throw CommunicationFailure(
                "COMMUNICATION_NOTIFICATION_${failure.kind.name}",
                CommunicationFailureKind.valueOf(failure.kind.name),
                "Guest channel notification could not be recorded",
            )
        }
    }
}
