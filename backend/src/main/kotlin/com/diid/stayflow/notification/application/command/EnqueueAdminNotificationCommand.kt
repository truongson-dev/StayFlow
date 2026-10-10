package com.diid.stayflow.notification.application.command

/**
 * A console notice about a Support ticket or subscription request, for the Admins the caller already resolved. [accommodationId] names the
 * hotel of a hotel ticket and is null for a ticket an Agency raised about itself.
 */
data class EnqueueAdminNotificationCommand(
    val ticketId: String?,
    val eventId: String,
    val kind: String,
    val adminIds: Set<String>,
    val title: String,
    val body: String,
    val params: Map<String, Any> = emptyMap(),
    val accommodationId: String? = null,
    val subscriptionRequestId: String? = null,
)
