package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportOwnerInbox
import com.diid.stayflow.support.application.port.outbound.SupportOwnerNotice
import com.diid.stayflow.support.application.port.outbound.SupportOwnerNoticeKind
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

/**
 * The Owner console notices Support raises, in the caller's transaction, when the party handling a hotel's ticket
 * answers or moves it. Titles and bodies are the English fallback; the console localizes from the kind and params.
 */
class SupportOwnerNotices(
    private val inbox: SupportOwnerInbox,
    private val agencies: SupportAgencies,
) {
    /** The handler wrote a public message on the hotel's ticket; an Agency handler is named, Admin is the console's default. */
    fun handlerReplied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
    ) = notify(
        ticket,
        hotel,
        SupportOwnerNoticeKind.SUPPORT_TICKET_REPLIED,
        "${message.id}:${SupportOwnerNoticeKind.SUPPORT_TICKET_REPLIED}",
        "Support replied on ${ticket.code}",
        message.content,
        handlerName(ticket, hotel)?.let { mapOf("handlerName" to it) } ?: emptyMap(),
    )

    /** The handler accepted or completed the hotel's ticket. */
    fun statusChanged(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) = notify(
        ticket,
        hotel,
        SupportOwnerNoticeKind.SUPPORT_TICKET_STATUS_CHANGED,
        "${ticket.id}:${SupportOwnerNoticeKind.SUPPORT_TICKET_STATUS_CHANGED}:${ticket.status.name}",
        "Support ticket ${ticket.code} is now ${ticket.status.name}",
        ticket.content,
        mapOf("status" to ticket.status.name),
    )

    private fun handlerName(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ): String? =
        hotel.agencyId
            ?.takeIf { ticket.handlingParty == HandlingParty.AGENCY }
            ?.let { agencies.names(setOf(it))[it] }

    private fun notify(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        kind: SupportOwnerNoticeKind,
        eventId: String,
        title: String,
        content: String,
        extra: Map<String, Any> = emptyMap(),
    ) {
        val preview = content.take(PREVIEW_LENGTH)
        inbox.notify(
            SupportOwnerNotice(
                hotel.ownerId,
                hotel.id,
                ticket.id,
                eventId,
                kind,
                title,
                preview,
                mapOf("ticketCode" to ticket.code, "category" to ticket.category.name, "contentPreview" to preview) + extra,
            ),
        )
    }

    private companion object {
        const val PREVIEW_LENGTH = 120
    }
}
