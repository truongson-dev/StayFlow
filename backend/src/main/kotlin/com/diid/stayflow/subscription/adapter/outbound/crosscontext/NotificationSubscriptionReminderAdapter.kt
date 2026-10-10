package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueSubscriptionExpiringNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueSubscriptionExpiringNotificationUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderNotices
import com.diid.stayflow.subscription.domain.model.SubscriptionReminderProperty
import java.time.Instant

/**
 * The Owner hears it in the hotel inbox with a push; the Agency in its Console inbox, limited to members who manage
 * the hotel and may read client plans. Clients localize from params; the stored text is the Vietnamese fallback.
 */
class NotificationSubscriptionReminderAdapter(
    private val owners: EnqueueSubscriptionExpiringNotificationUseCase,
    private val agencies: EnqueueAgencyNotificationUseCase,
) : SubscriptionReminderNotices {
    override fun owner(
        eventId: String,
        ownerId: String,
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    ) = owners.execute(
        EnqueueSubscriptionExpiringNotificationCommand(
            property.accommodationId,
            "$eventId:${property.accommodationId}",
            ownerId,
            TITLE,
            body(property, expiresAt) + " Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.",
            expiresAt,
            params(property, expiresAt),
        ),
    )

    override fun agency(
        eventId: String,
        agencyId: String,
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    ) = agencies.execute(
        EnqueueAgencyNotificationCommand(
            setOf(agencyId),
            "$eventId:${property.accommodationId}",
            KIND,
            TITLE,
            body(property, expiresAt) + " Theo dõi yêu cầu gia hạn của chủ cơ sở.",
            property.accommodationId,
            property.accommodationId,
            AGENCY_PERMISSION,
            params(property, expiresAt),
        ),
    )

    private fun body(
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    ) = "${property.name}: gói hết hạn lúc ${property.localExpiry(expiresAt)}."

    private fun params(
        property: SubscriptionReminderProperty,
        expiresAt: Instant,
    ): Map<String, Any> =
        mapOf(
            "propertyName" to property.name,
            "expiresAt" to expiresAt.toString(),
            "expiresAtLocal" to property.localExpiry(expiresAt),
        )

    private companion object {
        const val KIND = "SUBSCRIPTION_EXPIRING"
        const val TITLE = "Gói StayFlow sắp hết hạn"
        const val AGENCY_PERMISSION = "admin.client.read"
    }
}
