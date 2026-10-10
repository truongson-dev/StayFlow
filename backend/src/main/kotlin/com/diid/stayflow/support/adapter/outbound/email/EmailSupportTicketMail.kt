package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailContent
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.OutboundMail
import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.application.port.outbound.SupportTicketMail
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import org.slf4j.LoggerFactory

/**
 * Lays each ticket mail out as HTML with a plain-text alternative and hands it to the shared mailer, which sends it after
 * the ticket action commits. One mail per recipient, so none sees another's address; one recipient whose mail cannot be
 * built or sent does not stop the others, and logs never carry addresses or transport details.
 */
class EmailSupportTicketMail(
    private val mailer: AfterCommitMailer,
    private val contents: SupportTicketMailContents,
    private val layout: MailLayout,
) : SupportTicketMail {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun opened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipients: List<SupportMailRecipient>,
    ) = each(recipients) { contents.opened(ticket, hotel, it) }

    override fun transferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipients: List<SupportMailRecipient>,
    ) = each(recipients) { contents.transferred(ticket, hotel, it) }

    override fun replied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
        recipients: List<SupportMailRecipient>,
    ) = each(recipients) { contents.replied(ticket, hotel, message, it) }

    private fun each(
        recipients: List<SupportMailRecipient>,
        content: (SupportMailRecipient) -> MailContent,
    ) = mailer.send(
        recipients.mapNotNull { recipient ->
            try {
                val rendered = layout.render(content(recipient))
                OutboundMail(recipient.email, rendered.subject, rendered.text, rendered.html)
            } catch (_: Exception) {
                logger.warn("Support ticket mail to a recipient could not be built; the ticket stays in the Console")
                null
            }
        },
    )
}
