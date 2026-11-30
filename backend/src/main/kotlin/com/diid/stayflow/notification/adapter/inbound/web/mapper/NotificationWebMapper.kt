package com.diid.stayflow.notification.adapter.inbound.web.mapper
import com.diid.stayflow.notification.adapter.inbound.web.response.AdminNotificationPageResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.AdminNotificationResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.AgencyNotificationPageResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.AgencyNotificationResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.MarkAllNotificationsReadResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.NotificationPageResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.NotificationResponse
import com.diid.stayflow.notification.adapter.inbound.web.response.UnreadNotificationCountResponse
import com.diid.stayflow.notification.application.result.AdminNotificationPageResult
import com.diid.stayflow.notification.application.result.AgencyNotificationPageResult
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.application.result.NotificationPageResult
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult

class NotificationWebMapper {
    fun page(result: NotificationPageResult) =
        NotificationPageResponse(
            result.items.map {
                NotificationResponse(
                    it.id,
                    it.kind,
                    it.requestId,
                    it.title,
                    it.body,
                    it.createdAt,
                    it.readAt,
                    it.pushStatus,
                    it.channelId,
                    it.messageId,
                    it.processId,
                    it.ticketId,
                    it.params,
                )
            },
            result.nextCursor,
        )

    fun adminPage(result: AdminNotificationPageResult) =
        AdminNotificationPageResponse(
            result.items.map {
                AdminNotificationResponse(
                    it.id,
                    it.kind,
                    it.ticketId,
                    it.accommodationId,
                    it.title,
                    it.body,
                    it.createdAt,
                    it.readAt,
                    it.params,
                    it.subscriptionRequestId,
                )
            },
            result.nextCursor,
        )

    fun agencyPage(result: AgencyNotificationPageResult) =
        AgencyNotificationPageResponse(
            result.items.map {
                AgencyNotificationResponse(
                    it.id,
                    it.kind,
                    it.targetId,
                    it.accommodationId,
                    it.title,
                    it.body,
                    it.createdAt,
                    it.readAt,
                    it.params,
                )
            },
            result.nextCursor,
        )

    fun count(result: UnreadNotificationCountResult) = UnreadNotificationCountResponse(result.count)

    fun marked(result: MarkAllNotificationsReadResult) = MarkAllNotificationsReadResponse(result.updated)
}
