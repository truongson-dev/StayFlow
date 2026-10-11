package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.CountUnreadNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.UnreadNotificationCountQuery
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories

class CountUnreadNotificationsService(
    private val repositories: NotificationInboxRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : CountUnreadNotificationsUseCase {
    override fun execute(query: UnreadNotificationCountQuery) =
        boundary.execute {
            work.execute {
                val recipient = access.require(query.actor, query.accommodationId)
                val repository = repositories.of(recipient.audience)
                val excluded = requireKnownKinds(query.excludeKinds)
                UnreadNotificationCountResult(repository.unreadCount(recipient.id, query.accommodationId, excluded))
            }
        }
}
