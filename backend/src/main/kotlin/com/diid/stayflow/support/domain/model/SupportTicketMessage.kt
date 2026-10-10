package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.invalid
import java.time.Instant

class SupportTicketMessage(
    val id: String,
    val ticketId: String,
    val sender: TicketSender,
    val content: String,
    val createdAt: Instant,
    val visibility: SupportMessageVisibility = SupportMessageVisibility(),
) {
    init {
        visibility.requireAuthor(sender)
        if (id.isBlank() || ticketId.isBlank() || content.isBlank()) invalid("Message identifiers and content are required")
    }
}
