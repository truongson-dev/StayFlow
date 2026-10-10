package com.diid.stayflow.support.application.port.outbound

import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

/**
 * Mail to the side waiting on a ticket: Admins when an Agency opens a ticket, and the Owner or Agency that raised it
 * when the handler answers or moves it. Calls are made inside the caller's transaction and the mail leaves only after it
 * commits; a failed or unconfigured transport never fails the ticket action. [hotelName] is null on an Agency's own ticket.
 */
interface SupportTicketFollowUpMail {
    /** An Agency opened a ticket about itself. */
    fun agencyTicketOpened(
        to: List<SupportMailRecipient>,
        ticket: SupportTicket,
        agencyName: String,
    )

    /** The handler wrote a public message on the ticket. */
    fun handlerReplied(
        to: SupportMailRecipient,
        ticket: SupportTicket,
        hotelName: String?,
        message: SupportTicketMessage,
    )

    /** The handler accepted or completed the ticket. */
    fun statusChanged(
        to: SupportMailRecipient,
        ticket: SupportTicket,
        hotelName: String?,
    )
}
