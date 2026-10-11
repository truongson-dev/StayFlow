package com.diid.stayflow.notification.domain.model

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

/**
 * A console notice about a Support ticket or subscription request. Admins have no push devices.
 * [accommodationId] names a hotel ticket; subscription requests can span several hotels.
 */
class AdminNotification private constructor(
    val id: String,
    val adminId: String,
    val eventId: String,
    val kind: String,
    val title: String,
    val body: String,
    val ticketId: String?,
    val accommodationId: String?,
    val createdAt: Instant,
    val readAt: Instant?,
    /** Flat values the console interpolates into localized text; user and DB content stays as-is. */
    val params: Map<String, Any>,
    val subscriptionRequestId: String?,
) {
    init {
        notificationRequire(
            listOf(id, adminId, eventId).none { it.isBlank() },
            NotificationFailureKind.INVALID_INPUT,
            "Notification scope is required",
        )
        notificationRequire(accommodationId?.isNotBlank() != false, NotificationFailureKind.INVALID_INPUT, "Notification hotel is blank")
        notificationRequire(kind in KINDS, NotificationFailureKind.INVALID_INPUT, "Unsupported Admin notification kind")
        notificationRequire(
            if (kind == SUBSCRIPTION_REQUEST_FORWARDED) {
                !subscriptionRequestId.isNullOrBlank() && ticketId == null && accommodationId == null
            } else {
                !ticketId.isNullOrBlank() && subscriptionRequestId == null
            },
            NotificationFailureKind.INVALID_INPUT,
            "Notification target must match its kind",
        )
        notificationRequire(
            title.length <= 200 && body.length <= 1000,
            NotificationFailureKind.INVALID_INPUT,
            "Notification preview is too long",
        )
        notificationRequire(
            params.size <= 10 && params.all { (key, value) -> key.isNotBlank() && value.isFlatPrimitive() },
            NotificationFailureKind.INVALID_INPUT,
            "Notification params must be flat primitive values",
        )
    }

    val recipient get() = NotificationRecipient(NotificationAudience.ADMIN, adminId)

    companion object {
        const val SUPPORT_TICKET_OPENED = "SUPPORT_TICKET_OPENED"
        const val SUPPORT_TICKET_TRANSFERRED = "SUPPORT_TICKET_TRANSFERRED"
        const val SUPPORT_TICKET_REPLIED = "SUPPORT_TICKET_REPLIED"
        const val SUBSCRIPTION_REQUEST_FORWARDED = "SUBSCRIPTION_REQUEST_FORWARDED"
        private val KINDS = setOf(SUPPORT_TICKET_OPENED, SUPPORT_TICKET_TRANSFERRED, SUPPORT_TICKET_REPLIED, SUBSCRIPTION_REQUEST_FORWARDED)

        fun enqueue(
            id: String,
            adminId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            ticketId: String?,
            accommodationId: String?,
            now: Instant,
            params: Map<String, Any> = emptyMap(),
            subscriptionRequestId: String? = null,
        ) = AdminNotification(id, adminId, eventId, kind, title, body, ticketId, accommodationId, now, null, params, subscriptionRequestId)

        internal fun rehydrate(
            id: String,
            adminId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            ticketId: String?,
            accommodationId: String?,
            createdAt: Instant,
            readAt: Instant?,
            params: Map<String, Any>,
            subscriptionRequestId: String? = null,
        ) = AdminNotification(
            id,
            adminId,
            eventId,
            kind,
            title,
            body,
            ticketId,
            accommodationId,
            createdAt,
            readAt,
            params,
            subscriptionRequestId,
        )
    }
}
