package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.ListAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.ListAgencyNotificationsQuery
import com.diid.stayflow.notification.application.result.AgencyNotificationPageResult
import com.diid.stayflow.notification.application.result.AgencyNotificationResult
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition

class ListAgencyNotificationsService(
    private val notifications: AgencyNotificationRepository,
    private val access: NotificationAccess,
    private val scopes: NotificationAgencyReadScope,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : ListAgencyNotificationsUseCase {
    override fun execute(query: ListAgencyNotificationsQuery) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAgency(query.actor)
                notificationRequire(query.limit in 1..100, NotificationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                val position = query.cursor?.let(NotificationCursor::decode)
                val rows = notifications.page(scopes.read(recipient.id), query.unreadOnly, position, query.limit + 1)
                val items = rows.take(query.limit)
                AgencyNotificationPageResult(
                    items.map {
                        AgencyNotificationResult(
                            it.id,
                            it.kind,
                            it.targetId,
                            it.accommodationId,
                            it.title,
                            it.body,
                            it.createdAt,
                            it.readAt,
                            it.params.ifEmpty { null },
                        )
                    },
                    if (rows.size > query.limit) {
                        items.last().let { NotificationCursor.encode(NotificationPosition(it.createdAt, it.id)) }
                    } else {
                        null
                    },
                )
            }
        }
}
