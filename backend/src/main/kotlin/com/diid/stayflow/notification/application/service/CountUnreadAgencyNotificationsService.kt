package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.CountUnreadAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.UnreadAgencyNotificationCountQuery
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository

class CountUnreadAgencyNotificationsService(
    private val notifications: AgencyNotificationRepository,
    private val access: NotificationAccess,
    private val scopes: NotificationAgencyReadScope,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : CountUnreadAgencyNotificationsUseCase {
    override fun execute(query: UnreadAgencyNotificationCountQuery) =
        boundary.execute {
            work.execute {
                UnreadNotificationCountResult(notifications.unreadCount(scopes.read(access.requireAgency(query.actor).id)))
            }
        }
}
