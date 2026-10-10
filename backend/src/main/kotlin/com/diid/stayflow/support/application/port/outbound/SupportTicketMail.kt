package com.diid.stayflow.support.application.port.outbound

import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

/** Who one mail goes to: the Agency or the Admin that handles a ticket. */
data class SupportMailRecipient(
    val name: String,
    val email: String,
)

/**
 * Mail about a hotel ticket, to the party that handles it now (the ticket's handling party). Calls are made inside the
 * caller's transaction and the mail leaves only after it commits. Each recipient gets its own mail, so none sees another's
 * address. Delivery is best effort: a failed or unconfigured transport never fails the ticket action it reports.
 */
interface SupportTicketMail {
    /** A hotel ticket was opened. */
    fun opened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipients: List<SupportMailRecipient>,
    )

    /** A hotel ticket was transferred to its new handler. */
    fun transferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipients: List<SupportMailRecipient>,
    )

    /** The hotel wrote [message] on its ticket. */
    fun replied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
        recipients: List<SupportMailRecipient>,
    )
}
