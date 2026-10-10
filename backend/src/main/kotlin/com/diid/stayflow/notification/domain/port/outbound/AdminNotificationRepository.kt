package com.diid.stayflow.notification.domain.port.outbound

import com.diid.stayflow.notification.domain.model.AdminNotification
import java.time.Instant

interface AdminNotificationRepository {
    /** False when this Admin already has the notification's event. */
    fun enqueue(notification: AdminNotification): Boolean

    fun page(
        adminId: String,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
    ): List<AdminNotification>

    fun unreadCount(adminId: String): Long

    fun markRead(
        adminId: String,
        id: String,
        at: Instant,
    ): Boolean

    fun markAllRead(
        adminId: String,
        at: Instant,
    ): Int
}
