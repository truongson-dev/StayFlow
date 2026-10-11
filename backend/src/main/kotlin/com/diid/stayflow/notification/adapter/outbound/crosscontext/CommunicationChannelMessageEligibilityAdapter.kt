package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.inbound.ReadChannelMessageNotificationPolicyUseCase
import com.diid.stayflow.communication.application.query.ReadChannelMessageNotificationPolicyQuery
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.notification.application.port.outbound.ChannelMessageEligibility
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind

class CommunicationChannelMessageEligibilityAdapter(
    private val policy: ReadChannelMessageNotificationPolicyUseCase,
) : ChannelMessageEligibility {
    override fun eligible(
        accommodationId: String,
        channelId: String,
        messageId: String,
        staffId: String,
    ): Boolean =
        try {
            policy.execute(ReadChannelMessageNotificationPolicyQuery(accommodationId, channelId, messageId, staffId)).eligible
        } catch (_: CommunicationOperationException) {
            throw NotificationFailure(
                "NOTIFICATION_CHANNEL_UNAVAILABLE",
                NotificationFailureKind.UNAVAILABLE,
                "Channel notification eligibility is unavailable",
            )
        }
}
