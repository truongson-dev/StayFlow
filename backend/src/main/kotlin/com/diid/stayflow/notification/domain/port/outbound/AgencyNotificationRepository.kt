package com.diid.stayflow.notification.domain.port.outbound

import com.diid.stayflow.notification.domain.model.AgencyNotification
import com.diid.stayflow.notification.domain.model.AgencyNotificationScope
import java.time.Instant

interface AgencyNotificationRepository {
    /** False when this Agency already has the notification's event. */
    fun enqueue(notification: AgencyNotification): Boolean

    fun page(
        scope: AgencyNotificationScope,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
    ): List<AgencyNotification>

    fun unreadCount(scope: AgencyNotificationScope): Long

    fun markRead(
        scope: AgencyNotificationScope,
        id: String,
        at: Instant,
    ): Boolean

    fun markAllRead(
        scope: AgencyNotificationScope,
        at: Instant,
    ): Int
}
