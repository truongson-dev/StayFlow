package com.diid.stayflow.notification.domain.model

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

/**
 * A console notice for one Agency about a Support ticket, a trial request, the hotels it now manages or a managed
 * hotel's expiring plan. Agencies have no devices, so nothing is pushed. [targetId] names the ticket, trial request or
 * hotel or subscription request; [accommodationId] the hotel of a hotel ticket or plan reminder, null for a shared
 * subscription request or a ticket the Agency raised itself.
 */
class AgencyNotification private constructor(
    val id: String,
    val agencyId: String,
    val eventId: String,
    val kind: String,
    val title: String,
    val body: String,
    val targetId: String?,
    val accommodationId: String?,
    val createdAt: Instant,
    val readAt: Instant?,
    /** Flat values the console interpolates into localized text; user and DB content stays as-is. */
    val params: Map<String, Any>,
    val membershipId: String,
) {
    init {
        notificationRequire(
            listOf(id, agencyId, eventId, membershipId).none { it.isBlank() },
            NotificationFailureKind.INVALID_INPUT,
            "Notification scope is required",
        )
        notificationRequire(kind in KINDS, NotificationFailureKind.INVALID_INPUT, "Unsupported Agency notification kind")
        notificationRequire(
            (kind == CLIENTS_TRANSFERRED) == (targetId == null) && targetId?.isBlank() != true,
            NotificationFailureKind.INVALID_INPUT,
            "Notification target does not match its kind",
        )
        notificationRequire(
            if (kind == SUBSCRIPTION_EXPIRING) {
                !accommodationId.isNullOrBlank() && targetId == accommodationId
            } else {
                accommodationId == null || (kind in TICKET_KINDS && accommodationId.isNotBlank())
            },
            NotificationFailureKind.INVALID_INPUT,
            "Only a hotel ticket or a hotel's plan reminder names a hotel",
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

    val recipient get() = NotificationRecipient(NotificationAudience.AGENCY, agencyId)

    companion object {
        const val TICKET_OPENED = "SUPPORT_TICKET_OPENED"
        const val TICKET_TRANSFERRED = "SUPPORT_TICKET_TRANSFERRED"
        const val TICKET_REPLIED = "SUPPORT_TICKET_REPLIED"
        const val TICKET_STATUS_CHANGED = "SUPPORT_TICKET_STATUS_CHANGED"
        const val TRIAL_REQUEST_SUBMITTED = "TRIAL_REQUEST_SUBMITTED"
        const val TRIAL_REQUEST_RELEASED = "TRIAL_REQUEST_RELEASED"
        const val CLIENTS_TRANSFERRED = "AGENCY_CLIENTS_TRANSFERRED"

        /** A managed hotel's plan locks within a day; [targetId] and [accommodationId] both name the hotel. */
        const val SUBSCRIPTION_EXPIRING = "SUBSCRIPTION_EXPIRING"
        const val SUBSCRIPTION_REQUEST_SUBMITTED = "SUBSCRIPTION_REQUEST_SUBMITTED"
        private val TICKET_KINDS = setOf(TICKET_OPENED, TICKET_TRANSFERRED, TICKET_REPLIED, TICKET_STATUS_CHANGED)
        private val KINDS =
            TICKET_KINDS +
                setOf(
                    TRIAL_REQUEST_SUBMITTED,
                    TRIAL_REQUEST_RELEASED,
                    CLIENTS_TRANSFERRED,
                    SUBSCRIPTION_EXPIRING,
                    SUBSCRIPTION_REQUEST_SUBMITTED,
                )

        fun enqueue(
            id: String,
            agencyId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            targetId: String?,
            accommodationId: String?,
            now: Instant,
            params: Map<String, Any>,
            membershipId: String,
        ) = AgencyNotification(id, agencyId, eventId, kind, title, body, targetId, accommodationId, now, null, params, membershipId)

        internal fun rehydrate(
            id: String,
            agencyId: String,
            eventId: String,
            kind: String,
            title: String,
            body: String,
            targetId: String?,
            accommodationId: String?,
            createdAt: Instant,
            readAt: Instant?,
            params: Map<String, Any>,
            membershipId: String,
        ) = AgencyNotification(id, agencyId, eventId, kind, title, body, targetId, accommodationId, createdAt, readAt, params, membershipId)
    }
}
