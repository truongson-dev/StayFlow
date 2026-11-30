package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAgencyNotice
import com.diid.stayflow.support.application.port.outbound.SupportAgencyNoticeKind
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TrialRequest

/**
 * The Agency console notices Support raises, in the caller's transaction. Hotel tickets and trial requests reach only
 * Agencies allowed to read them; an Agency always hears about its own tickets. Titles and bodies are the English
 * fallback; the console localizes from the kind and params.
 */
class SupportAgencyNotices(
    private val inbox: SupportAgencyInbox,
) {
    /** A hotel ticket the hotel's Agency handles from the start. */
    fun ticketOpened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) = hotelTicket(
        ticket,
        hotel,
        SupportAgencyNoticeKind.SUPPORT_TICKET_OPENED,
        "${ticket.id}:OPENED",
        "New support ticket from ${hotel.name}",
        ticket.content,
    )

    /** A hotel ticket handed to the hotel's Agency; it may come back more than once. */
    fun ticketTransferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) = hotelTicket(
        ticket,
        hotel,
        SupportAgencyNoticeKind.SUPPORT_TICKET_TRANSFERRED,
        "${ticket.id}:TRANSFERRED:${ticket.updatedAt.toEpochMilli()}",
        "Support ticket ${ticket.code} was transferred to you",
        ticket.content,
    )

    /** The hotel wrote on a ticket its Agency handles. */
    fun hotelReplied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
    ) = hotelTicket(
        ticket,
        hotel,
        SupportAgencyNoticeKind.SUPPORT_TICKET_REPLIED,
        "${message.id}:REPLIED",
        "${hotel.name} replied on ${ticket.code}",
        message.content,
    )

    /** Admin wrote on a ticket the Agency raised. */
    fun adminReplied(
        ticket: SupportTicket,
        message: SupportTicketMessage,
    ) = ownTicket(
        ticket,
        SupportAgencyNoticeKind.SUPPORT_TICKET_REPLIED,
        "${message.id}:REPLIED",
        "Admin replied on ${ticket.code}",
        message.content.take(PREVIEW_LENGTH),
        mapOf("contentPreview" to message.content.take(PREVIEW_LENGTH)),
    )

    /** Admin accepted or completed a ticket the Agency raised; each status is reached once. */
    fun statusChanged(ticket: SupportTicket) =
        ownTicket(
            ticket,
            SupportAgencyNoticeKind.SUPPORT_TICKET_STATUS_CHANGED,
            "${ticket.id}:${ticket.status.name}",
            "Support ticket ${ticket.code} is now ${ticket.status.name.lowercase()}",
            "",
            mapOf("status" to ticket.status.name),
        )

    fun trialSubmitted(
        request: TrialRequest,
        agencyIds: Set<String>,
    ) = trial(request, agencyIds, SupportAgencyNoticeKind.TRIAL_REQUEST_SUBMITTED, "${request.id}:SUBMITTED", "New free-trial request")

    /** A claimed request is open again; it may be released more than once. */
    fun trialReleased(
        request: TrialRequest,
        agencyIds: Set<String>,
    ) = trial(
        request,
        agencyIds,
        SupportAgencyNoticeKind.TRIAL_REQUEST_RELEASED,
        "${request.id}:RELEASED:${request.updatedAt.toEpochMilli()}",
        "Free-trial request ${request.code} is open again",
    )

    private fun hotelTicket(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        kind: SupportAgencyNoticeKind,
        eventId: String,
        title: String,
        content: String,
    ) {
        val agencyId = hotel.agencyId ?: return
        val preview = content.take(PREVIEW_LENGTH)
        inbox.notify(
            SupportAgencyNotice(
                setOf(agencyId),
                eventId,
                kind,
                title,
                preview,
                ticket.id,
                hotel.id,
                SupportCapability.READ,
                mapOf(
                    "ticketCode" to ticket.code,
                    "hotelName" to hotel.name,
                    "category" to ticket.category.name,
                    "contentPreview" to preview,
                ),
            ),
        )
    }

    private fun ownTicket(
        ticket: SupportTicket,
        kind: SupportAgencyNoticeKind,
        eventId: String,
        title: String,
        body: String,
        params: Map<String, Any>,
    ) {
        val agencyId = ticket.agencyId ?: return
        inbox.notify(
            SupportAgencyNotice(
                setOf(agencyId),
                eventId,
                kind,
                title,
                body,
                ticket.id,
                null,
                null,
                mapOf("ticketCode" to ticket.code, "category" to ticket.category.name) + params,
            ),
        )
    }

    private fun trial(
        request: TrialRequest,
        agencyIds: Set<String>,
        kind: SupportAgencyNoticeKind,
        eventId: String,
        title: String,
    ) {
        if (agencyIds.isEmpty()) return
        inbox.notify(
            SupportAgencyNotice(
                agencyIds,
                eventId,
                kind,
                title,
                "${request.code} · ${request.fullName}",
                request.id,
                null,
                SupportCapability.TRIAL_READ,
                mapOf("requestCode" to request.code, "fullName" to request.fullName),
            ),
        )
    }

    private companion object {
        const val PREVIEW_LENGTH = 120
    }
}
