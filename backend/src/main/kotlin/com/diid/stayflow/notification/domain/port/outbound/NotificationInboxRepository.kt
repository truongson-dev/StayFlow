package com.diid.stayflow.notification.domain.port.outbound

import com.diid.stayflow.notification.domain.model.Notification
import java.time.Instant

fun interface NotificationInboxRepositories {
    fun of(audience: com.diid.stayflow.notification.domain.model.NotificationAudience): NotificationInboxRepository
}

/** [excludeKinds] leaves those kinds out of a listing, a count or a read-all; empty keeps every kind. */
interface NotificationInboxRepository {
    fun page(
        recipientId: String,
        accommodationId: String,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
        excludeKinds: Set<String> = emptySet(),
    ): List<Notification>

    fun unreadCount(
        recipientId: String,
        accommodationId: String,
        excludeKinds: Set<String> = emptySet(),
    ): Long

    fun markRead(
        recipientId: String,
        accommodationId: String,
        id: String,
        at: Instant,
    ): Boolean

    fun markAllRead(
        recipientId: String,
        accommodationId: String,
        at: Instant,
        excludeKinds: Set<String> = emptySet(),
    ): Int

    /** Marks the recipient's unread CHANNEL_MESSAGE notices of channel [channelId] read at [at]; returns how many. */
    fun markChannelRead(
        recipientId: String,
        accommodationId: String,
        channelId: String,
        at: Instant,
    ): Int

    /**
     * Withdraws the [kind] notifications whose param [param] is [value]: unread ones are read at [at] and a pending push is
     * cancelled. Returns the recipient of each notification it changed (one entry per notification).
     */
    fun withdraw(
        accommodationId: String,
        kind: String,
        param: String,
        value: String,
        at: Instant,
    ): List<String>

    /**
     * Every notification of task [requestId], read or not, names the room [roomCode] from now on (none when null), so a
     * pending push and the inbox show where the task is now; returns the recipients it changed.
     */
    fun relocateTask(
        accommodationId: String,
        requestId: String,
        roomCode: String?,
    ): Set<String>

    /** Marks the unread [kinds] notifications of task [requestId] read at [at]; returns the recipients it changed. */
    fun resolveTask(
        accommodationId: String,
        requestId: String,
        kinds: Set<String>,
        at: Instant,
    ): Set<String>
}

data class NotificationPosition(
    val createdAt: Instant,
    val id: String,
)
