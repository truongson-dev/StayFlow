package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.port.inbound.ListNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.query.ListNotificationsQuery
import com.diid.stayflow.notification.application.result.NotificationPageResult
import com.diid.stayflow.notification.application.result.NotificationResult
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition

class ListNotificationsService(
    private val repositories: NotificationInboxRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val boundary: NotificationBoundary,
) : ListNotificationsUseCase {
    override fun execute(query: ListNotificationsQuery) =
        boundary.execute {
            work.execute {
                val recipient = access.require(query.actor, query.accommodationId)
                val repository = repositories.of(recipient.audience)
                notificationRequire(query.limit in 1..100, NotificationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                val excluded = requireKnownKinds(query.excludeKinds)
                val position = query.cursor?.let(NotificationCursor::decode)
                val rows = repository.page(recipient.id, query.accommodationId, query.unreadOnly, position, query.limit + 1, excluded)
                val items = rows.take(query.limit)
                NotificationPageResult(
                    items.map {
                        NotificationResult(
                            it.id,
                            it.kind,
                            it.requestId,
                            it.title,
                            it.body,
                            it.createdAt,
                            it.readAt,
                            it.pushStatus.name,
                            it.channelId,
                            it.messageId,
                            it.processId,
                            it.ticketId,
                            it.params.ifEmpty { null },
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
