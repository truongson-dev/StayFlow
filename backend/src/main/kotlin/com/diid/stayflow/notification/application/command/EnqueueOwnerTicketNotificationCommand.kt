package com.diid.stayflow.notification.application.command

/**
 * A console notice for the Owner of [accommodationId] that the party handling their hotel's Support ticket [ticketId]
 * answered or moved it. [kind] is one of `Notification.OWNER_TICKET_KINDS`.
 */
data class EnqueueOwnerTicketNotificationCommand(
    val accommodationId: String,
    val ownerId: String,
    val ticketId: String,
    val eventId: String,
    val kind: String,
    val title: String,
    val body: String,
    val params: Map<String, Any> = emptyMap(),
)
