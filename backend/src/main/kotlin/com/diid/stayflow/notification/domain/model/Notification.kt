package com.diid.stayflow.notification.domain.model

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

enum class NotificationPushStatus {
    PENDING,
    DONE,
    CANCELLED,
    NOT_REQUESTED,
}

class Notification private constructor(
    val id: String,
    val accommodationId: String,
    val requestId: String?,
    val recipientId: String,
    val eventId: String,
    val kind: String,
    val title: String,
    val body: String,
    val pushStatus: NotificationPushStatus,
    val expiresAt: Instant,
    val nextAttemptAt: Instant,
    val createdAt: Instant,
    val readAt: Instant? = null,
    val channelId: String? = null,
    val messageId: String? = null,
    val processId: String? = null,
    val audience: NotificationAudience = NotificationAudience.STAFF,
    /** Flat values a client or push renderer interpolates into localized text; user and DB content stays as-is. */
    val params: Map<String, Any> = emptyMap(),
    /** The Support ticket an Owner ticket notice is about; null for every other kind. */
    val ticketId: String? = null,
) {
    init {
        notificationRequire(
            listOf(id, accommodationId, recipientId, eventId).none { it.isBlank() },
            NotificationFailureKind.INVALID_INPUT,
            "Notification scope is required",
        )
        notificationRequire(
            kind in KINDS,
            NotificationFailureKind.INVALID_INPUT,
            "Unsupported notification kind",
        )
        notificationRequire(
            when (kind) {
                "CHANNEL_MESSAGE" -> {
                    requestId == null && !channelId.isNullOrBlank() && !messageId.isNullOrBlank() && processId == null
                }

                "PROCESS_BOTTLENECK" -> {
                    requestId == null && channelId == null && messageId == null && !processId.isNullOrBlank()
                }

                // A ticket notice has no task, channel or process source: the ticket is its only source.
                in OWNER_TICKET_KINDS -> {
                    requestId == null && channelId == null && messageId == null && processId == null && !ticketId.isNullOrBlank()
                }

                // None has a task, channel or process source: the booking, the shift, the stay, the plan's expiry or the
                // debt travels in params.
                "CHECKOUT_REQUESTED", "WORK_SHIFT_ENDING", "GUEST_QR_READY", SUBSCRIPTION_EXPIRING, DEBT_DUE -> {
                    requestId == null && channelId == null && messageId == null &&
                        processId == null
                }

                else -> {
                    !requestId.isNullOrBlank() && channelId == null && messageId == null && processId == null
                }
            },
            NotificationFailureKind.INVALID_INPUT,
            "Notification source is invalid",
        )
        notificationRequire(
            ticketId == null || kind in OWNER_TICKET_KINDS,
            NotificationFailureKind.INVALID_INPUT,
            "Only a ticket notice names a ticket",
        )
        notificationRequire(
            if (audience == NotificationAudience.OWNER) kind in OWNER_KINDS else kind in STAFF_KINDS,
            NotificationFailureKind.INVALID_INPUT,
            "Unsupported Owner notification kind",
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

    val recipient get() = NotificationRecipient(audience, recipientId)

    fun pending(now: Instant) = pushStatus == NotificationPushStatus.PENDING && now < expiresAt

    /** A pending notification follows the current business deadline, including extensions. */
    fun reviseExpiry(deadline: Instant): Notification =
        if (pushStatus == NotificationPushStatus.PENDING) {
            Notification(
                id,
                accommodationId,
                requestId,
                recipientId,
                eventId,
                kind,
                title,
                body,
                pushStatus,
                deadline,
                nextAttemptAt,
                createdAt,
                readAt,
                channelId,
                messageId,
                processId,
                audience,
                params,
                ticketId,
            )
        } else {
            this
        }

    fun claim(now: Instant): Notification {
        notificationRequire(pending(now) && nextAttemptAt <= now, NotificationFailureKind.CONFLICT, "Notification is not due")
        return Notification(
            id,
            accommodationId,
            requestId,
            recipientId,
            eventId,
            kind,
            title,
            body,
            pushStatus,
            expiresAt,
            now.plusSeconds(30),
            createdAt,
            readAt,
            channelId,
            messageId,
            processId,
            audience,
            params,
            ticketId,
        )
    }

    fun cancel() =
        if (pushStatus == NotificationPushStatus.PENDING) {
            Notification(
                id,
                accommodationId,
                requestId,
                recipientId,
                eventId,
                kind,
                title,
                body,
                NotificationPushStatus.CANCELLED,
                expiresAt,
                nextAttemptAt,
                createdAt,
                readAt,
                channelId,
                messageId,
                processId,
                audience,
                params,
                ticketId,
            )
        } else {
            this
        }

    fun afterAttempt(
        deliveries: List<PushDelivery>,
        now: Instant,
    ): Notification {
        if (pushStatus != NotificationPushStatus.PENDING) return this
        notificationRequire(
            deliveries.all { it.notificationId == id },
            NotificationFailureKind.CONFLICT,
            "Deliveries must belong to this notification",
        )
        val attempts = deliveries.maxOfOrNull { it.attempts } ?: 0
        val complete = deliveries.isNotEmpty() && deliveries.none { it.status == PushDeliveryStatus.PENDING }
        return Notification(
            id,
            accommodationId,
            requestId,
            recipientId,
            eventId,
            kind,
            title,
            body,
            if (complete) NotificationPushStatus.DONE else NotificationPushStatus.PENDING,
            expiresAt,
            now.plusSeconds(minOf(300L, 30L * (1L shl minOf(attempts, 3)))),
            createdAt,
            readAt,
            channelId,
            messageId,
            processId,
            audience,
            params,
            ticketId,
        )
    }

    override fun equals(other: Any?): Boolean =
        other is Notification &&
            id == other.id && accommodationId == other.accommodationId && requestId == other.requestId &&
            recipientId == other.recipientId && eventId == other.eventId && kind == other.kind && title == other.title &&
            body == other.body && pushStatus == other.pushStatus && expiresAt == other.expiresAt &&
            nextAttemptAt == other.nextAttemptAt &&
            createdAt == other.createdAt &&
            readAt == other.readAt &&
            channelId == other.channelId &&
            messageId == other.messageId &&
            processId == other.processId && audience == other.audience && params == other.params &&
            ticketId == other.ticketId

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            accommodationId,
            requestId,
            recipientId,
            eventId,
            kind,
            title,
            body,
            pushStatus,
            expiresAt,
            nextAttemptAt,
            createdAt,
            readAt,
            channelId,
            messageId,
            processId,
            audience,
            params,
            ticketId,
        )

    companion object {
        /** A property's plan locks within a day; only its Owner hears it here. */
        const val SUBSCRIPTION_EXPIRING = "SUBSCRIPTION_EXPIRING"

        /** A supplier payable falls due within a day or is overdue; its Owner and the staff who settle debts hear it. */
        const val DEBT_DUE = "DEBT_DUE"

        val KINDS =
            setOf(
                "TASK_AVAILABLE",
                "TASK_REMINDER",
                "TASK_PROCESSING_REMINDER",
                "TASK_PROCESSING_OVERDUE",
                "TASK_ESCALATED",
                "TASK_ASSIGNED",
                "TASK_RESUMED",
                "TASK_RELEASED",
                "TASK_COMPLETED",
                "TASK_GUEST_MESSAGE",
                "LEGACY_TASK_BROADCAST",
                "CHANNEL_MESSAGE",
                "PROCESS_BOTTLENECK",
                "CHECKOUT_REQUESTED",
                "WORK_SHIFT_ENDING",
                "GUEST_QR_READY",
                "SUPPORT_TICKET_REPLIED",
                "SUPPORT_TICKET_STATUS_CHANGED",
                SUBSCRIPTION_EXPIRING,
                DEBT_DUE,
            )

        /**
         * What the party handling a hotel's Support ticket tells the hotel's Owner. Console bell only: an Owner inbox row
         * with no push, whose only source is the ticket.
         */
        val OWNER_TICKET_KINDS = setOf("SUPPORT_TICKET_REPLIED", "SUPPORT_TICKET_STATUS_CHANGED")

        /** The Owner inbox carries only these; staff also receive a bottleneck or a debt reminder, never a plan reminder or ticket notice. */
        val OWNER_KINDS = setOf("PROCESS_BOTTLENECK", SUBSCRIPTION_EXPIRING, DEBT_DUE) + OWNER_TICKET_KINDS

        /** A staff inbox carries every other kind, a bottleneck included. */
        val STAFF_KINDS = KINDS - setOf(SUBSCRIPTION_EXPIRING) - OWNER_TICKET_KINDS

        /**
         * A task's offers to a pool, and the guest messages the dispatchers hear while nobody holds it. Once the task is
         * claimed, assigned, completed or cancelled, or a newer offer of it goes out, nobody can act on them any more, so
         * they are resolved (read) for every recipient instead of staying unread in each inbox.
         */
        val TASK_OFFER_KINDS =
            setOf("TASK_AVAILABLE", "TASK_REMINDER", "TASK_ESCALATED", "TASK_GUEST_MESSAGE", "LEGACY_TASK_BROADCAST")

        /** Once a task is completed or cancelled, its hand-over and return notices are resolved along with its offers. */
        val TASK_FINISHED_KINDS =
            TASK_OFFER_KINDS +
                setOf("TASK_ASSIGNED", "TASK_RESUMED", "TASK_RELEASED", "TASK_PROCESSING_REMINDER", "TASK_PROCESSING_OVERDUE")

        fun enqueue(
            id: String,
            accommodationId: String,
            requestId: String?,
            recipientId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            expiresAt: Instant,
            now: Instant,
            channelId: String? = null,
            messageId: String? = null,
            processId: String? = null,
            audience: NotificationAudience = NotificationAudience.STAFF,
            params: Map<String, Any> = emptyMap(),
            ticketId: String? = null,
        ): Notification =
            Notification(
                id,
                accommodationId,
                requestId,
                recipientId,
                eventId,
                kind,
                title,
                body,
                if (kind in OWNER_TICKET_KINDS) NotificationPushStatus.NOT_REQUESTED else NotificationPushStatus.PENDING,
                expiresAt,
                now,
                now,
                null,
                channelId,
                messageId,
                processId,
                audience,
                params,
                ticketId,
            ).also {
                notificationRequire(
                    kind != "LEGACY_TASK_BROADCAST",
                    NotificationFailureKind.INVALID_INPUT,
                    "Legacy records cannot be enqueued",
                )
            }

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            requestId: String?,
            recipientId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            pushStatus: NotificationPushStatus,
            expiresAt: Instant,
            nextAttemptAt: Instant,
            createdAt: Instant,
            readAt: Instant? = null,
            channelId: String? = null,
            messageId: String? = null,
            processId: String? = null,
            audience: NotificationAudience = NotificationAudience.STAFF,
            params: Map<String, Any> = emptyMap(),
            ticketId: String? = null,
        ): Notification =
            Notification(
                id,
                accommodationId,
                requestId,
                recipientId,
                eventId,
                kind,
                title,
                body,
                pushStatus,
                expiresAt,
                nextAttemptAt,
                createdAt,
                readAt,
                channelId,
                messageId,
                processId,
                audience,
                params,
                ticketId,
            )
    }
}

internal fun Any.isFlatPrimitive() = this is String || this is Number || this is Boolean
