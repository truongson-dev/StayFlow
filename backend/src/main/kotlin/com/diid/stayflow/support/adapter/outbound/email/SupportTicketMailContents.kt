package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.MailContent
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailFooter
import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import org.springframework.context.MessageSource
import org.springframework.web.util.UriUtils
import java.util.Locale

/**
 * Words of each hotel-ticket mail. The Agency and Admin who handle tickets read Vietnamese. A mail names the ticket,
 * the hotel, its category and a preview of what was written, and links to the ticket in the Console of the party that
 * reads it: the Agency's under `/provider/tickets` of [consoleUrl], Admin's under `/admin/tickets` of [adminConsoleUrl].
 * [websiteUrl] is the public website root the footer links to.
 */
class SupportTicketMailContents(
    private val messages: MessageSource,
    consoleUrl: String,
    adminConsoleUrl: String,
    websiteUrl: String,
) {
    private val console = consoleUrl.trimEnd('/')
    private val adminConsole = adminConsoleUrl.trimEnd('/')
    private val website = websiteUrl.trimEnd('/') + "/"

    fun opened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipient: SupportMailRecipient,
    ) = content("opened", ticket, hotel, recipient, ticket.content, LABEL_CONTENT)

    fun transferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipient: SupportMailRecipient,
    ) = content("transferred.${ticket.handlingParty.name}", ticket, hotel, recipient, ticket.content, LABEL_CONTENT)

    fun replied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
        recipient: SupportMailRecipient,
    ) = content("replied", ticket, hotel, recipient, message.content, LABEL_REPLY)

    private fun content(
        event: String,
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        recipient: SupportMailRecipient,
        written: String,
        writtenLabel: String,
    ): MailContent {
        val party = ticket.handlingParty
        // Every text takes the hotel as {0} and the ticket code as {1}.
        val about = arrayOf<Any>(hotel.name, ticket.code)
        val text = { key: String, args: Array<Any>? -> message("$event.$key", args) }
        return MailContent(
            language = LOCALE.language,
            subject = text("subject", about),
            preheader = text("preheader", about),
            tagline = message("brand.tagline"),
            badge = text("badge", null),
            heading = text("heading", null),
            paragraphs = listOf(message("greeting.${party.name}", arrayOf(recipient.name)), text("body", about)),
            steps = emptyList(),
            reached = 0,
            section = message("section"),
            details =
                listOf(
                    MailDetail(message("label.code"), ticket.code),
                    MailDetail(message("label.hotel"), hotel.name),
                    MailDetail(message("label.category"), message("category.${ticket.category.name}")),
                    MailDetail(message(writtenLabel), preview(written)),
                ),
            action = message("action") to ticketUrl(party, hotel.id, ticket.id),
            note = message("note"),
            signature = listOf(message("signature.closing"), message("signature.team")),
            footer =
                MailFooter(
                    notices = listOf(message("footer.automatic.${party.name}")),
                    website = message("footer.website") to website,
                    privacy = message("footer.privacy") to website + message("footer.privacy-path"),
                ),
        )
    }

    private fun ticketUrl(
        party: HandlingParty,
        hotelId: String,
        ticketId: String,
    ): String {
        val (origin, area) = if (party == HandlingParty.AGENCY) console to "provider" else adminConsole to "admin"
        return "$origin/$area/tickets/${UriUtils.encodePathSegment(
            hotelId,
            Charsets.UTF_8,
        )}/${UriUtils.encodePathSegment(ticketId, Charsets.UTF_8)}"
    }

    /** Enough to recognize the request; the whole thread stays in the Console. */
    private fun preview(written: String) = if (written.length <= PREVIEW_LENGTH) written else written.take(PREVIEW_LENGTH).trimEnd() + "…"

    private fun message(
        key: String,
        args: Array<Any>? = null,
    ) = messages.getMessage("support.ticket.mail.$key", args, LOCALE)

    private companion object {
        val LOCALE: Locale = Locale.forLanguageTag("vi")
        const val PREVIEW_LENGTH = 300
        const val LABEL_CONTENT = "label.content"
        const val LABEL_REPLY = "label.reply"
    }
}
