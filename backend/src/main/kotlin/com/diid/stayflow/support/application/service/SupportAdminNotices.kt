package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAdminInbox
import com.diid.stayflow.support.application.port.outbound.SupportAdminNotice
import com.diid.stayflow.support.application.port.outbound.SupportAdminNoticeKind
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

/**
 * The Admin console notices Support raises, in the caller's transaction, for every active Admin. Titles and bodies are
 * the English fallback; the console localizes from the kind and params.
 */
class SupportAdminNotices(
    private val inbox: SupportAdminInbox,
    private val admins: SupportAdmins,
) {
    /** A ticket an Agency raised about itself, which only Admin handles. */
    fun agencyTicketOpened(
        ticket: SupportTicket,
        agencyName: String,
    ) = notify(
        ticket,
        null,
        SupportAdminNoticeKind.SUPPORT_TICKET_OPENED,
        "${ticket.id}:${SupportAdminNoticeKind.SUPPORT_TICKET_OPENED}",
        "New support ticket from $agencyName",
        ticket.content,
        mapOf("agencyName" to agencyName),
    )

    /** A hotel ticket Admin handles from the start: the hotel has no Agency. */
    fun ticketOpened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) = notify(
        ticket,
        hotel,
        SupportAdminNoticeKind.SUPPORT_TICKET_OPENED,
        "${ticket.id}:${SupportAdminNoticeKind.SUPPORT_TICKET_OPENED}",
        "New support ticket from ${hotel.name}",
        ticket.content,
    )

    /** A hotel ticket handed to Admin; it may come back more than once. */
    fun ticketTransferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) = notify(
        ticket,
        hotel,
        SupportAdminNoticeKind.SUPPORT_TICKET_TRANSFERRED,
        "${ticket.id}:${SupportAdminNoticeKind.SUPPORT_TICKET_TRANSFERRED}:${ticket.updatedAt.toEpochMilli()}",
        "Support ticket ${ticket.code} was transferred to Admin",
        ticket.content,
    )

    /** The hotel wrote on a ticket Admin handles. */
    fun hotelReplied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
    ) = notify(
        ticket,
        hotel,
        SupportAdminNoticeKind.SUPPORT_TICKET_REPLIED,
        "${message.id}:${SupportAdminNoticeKind.SUPPORT_TICKET_REPLIED}",
        "${hotel.name} replied on ${ticket.code}",
        message.content,
    )

    private fun notify(
        ticket: SupportTicket,
        hotel: SupportAccommodation?,
        kind: SupportAdminNoticeKind,
        eventId: String,
        title: String,
        content: String,
        extra: Map<String, Any> = emptyMap(),
    ) {
        val adminIds = admins.activeIds()
        if (adminIds.isEmpty()) return
        val preview = content.take(PREVIEW_LENGTH)
        inbox.notify(
            SupportAdminNotice(
                adminIds,
                eventId,
                kind,
                title,
                preview,
                ticket.id,
                hotel?.id,
                mapOf("ticketCode" to ticket.code, "category" to ticket.category.name, "contentPreview" to preview) +
                    (hotel?.let { mapOf("hotelName" to it.name) } ?: emptyMap()) + extra,
            ),
        )
    }

    private companion object {
        const val PREVIEW_LENGTH = 120
    }
}
