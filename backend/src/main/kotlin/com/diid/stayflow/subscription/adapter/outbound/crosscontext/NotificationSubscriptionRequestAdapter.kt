package com.diid.stayflow.subscription.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.EnqueueAdminNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotice
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotifications

class NotificationSubscriptionRequestAdapter(
    private val agencies: EnqueueAgencyNotificationUseCase,
    private val admins: EnqueueAdminNotificationUseCase,
) : SubscriptionRequestNotifications {
    override fun forwarded(
        requestId: String,
        adminIds: Set<String>,
        agencyName: String,
        notice: SubscriptionRequestNotice,
    ) = admins.execute(
        EnqueueAdminNotificationCommand(
            ticketId = null,
            subscriptionRequestId = requestId,
            eventId = "subscription-request:$requestId:forwarded",
            kind = "SUBSCRIPTION_REQUEST_FORWARDED",
            adminIds = adminIds,
            title = "Agency đã chuyển yêu cầu gói StayFlow",
            body =
                "$agencyName: ${notice.propertyNames.joinToString(" · ")} · ${notice.planName} · ${notice.months} tháng. " +
                    "Chờ ADMIN xét duyệt và kích hoạt.",
            params =
                mapOf(
                    "agencyName" to agencyName,
                    "propertyNames" to notice.propertyNames.joinToString(" · "),
                    "planName" to notice.planName,
                    "months" to notice.months,
                ),
        ),
    )

    override fun submitted(
        requestId: String,
        agencyId: String,
        accommodationIds: Set<String>,
        notice: SubscriptionRequestNotice,
    ) = agencies.execute(
        EnqueueAgencyNotificationCommand(
            agencyIds = setOf(agencyId),
            eventId = "subscription-request:$requestId:submitted",
            kind = "SUBSCRIPTION_REQUEST_SUBMITTED",
            title = "Có yêu cầu gói StayFlow mới",
            body =
                "${notice.propertyNames.joinToString(" · ")}: ${notice.planName} · ${notice.months} tháng. " +
                    "Xem yêu cầu để duyệt và chuyển StayFlow kích hoạt.",
            targetId = requestId,
            permission = "admin.subscription.request",
            params =
                mapOf(
                    "propertyNames" to notice.propertyNames.joinToString(" · "),
                    "planName" to notice.planName,
                    "months" to notice.months,
                ),
            requiredAccommodationIds = accommodationIds,
        ),
    )
}
