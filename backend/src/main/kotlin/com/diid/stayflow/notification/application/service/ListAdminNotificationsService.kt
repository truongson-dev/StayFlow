package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.ListAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.ListAdminNotificationsQuery
import com.diid.stayflow.notification.application.result.AdminNotificationPageResult
import com.diid.stayflow.notification.application.result.AdminNotificationResult
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition

class ListAdminNotificationsService(
    private val notifications: AdminNotificationRepository,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : ListAdminNotificationsUseCase {
    override fun execute(query: ListAdminNotificationsQuery) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAdmin(query.actor)
                notificationRequire(query.limit in 1..100, NotificationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                val position = query.cursor?.let(NotificationCursor::decode)
                val rows = notifications.page(recipient.id, query.unreadOnly, position, query.limit + 1)
                val items = rows.take(query.limit)
                AdminNotificationPageResult(
                    items.map {
                        AdminNotificationResult(
                            it.id,
                            it.kind,
                            it.ticketId,
                            it.accommodationId,
                            it.title,
                            it.body,
                            it.createdAt,
                            it.readAt,
                            it.params.ifEmpty { null },
                            it.subscriptionRequestId,
                        )
                    },
                    if (rows.size >
                        query.limit
                    ) {
                        items.last().let { NotificationCursor.encode(NotificationPosition(it.createdAt, it.id)) }
                    } else {
                        null
                    },
                )
            }
        }
}
