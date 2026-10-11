package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.CountUnreadAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.UnreadAdminNotificationCountQuery
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository

class CountUnreadAdminNotificationsService(
    private val notifications: AdminNotificationRepository,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : CountUnreadAdminNotificationsUseCase {
    override fun execute(query: UnreadAdminNotificationCountQuery) =
        boundary.execute {
            work.execute {
                UnreadNotificationCountResult(notifications.unreadCount(access.requireAdmin(query.actor).id))
            }
        }
}
