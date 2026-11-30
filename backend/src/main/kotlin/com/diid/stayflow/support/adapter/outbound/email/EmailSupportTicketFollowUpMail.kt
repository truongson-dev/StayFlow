package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.application.port.outbound.SupportTicketFollowUpMail
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketStatus

/**
 * Vietnamese follow-up mail on a ticket, queued on the shared mailer so it leaves only after the ticket action commits.
 * A mail carries a short preview of what was written; the whole thread stays in the Console of the side that reads it.
 */
class EmailSupportTicketFollowUpMail(
    private val mailer: AfterCommitMailer,
    private val notices: MailNotices,
) : SupportTicketFollowUpMail {
    override fun agencyTicketOpened(
        to: List<SupportMailRecipient>,
        ticket: SupportTicket,
        agencyName: String,
    ) = to.forEach {
        send(
            it,
            "Đối tác $agencyName vừa gửi ticket ${ticket.code}",
            "Có ticket hỗ trợ mới từ đối tác",
            "Đối tác $agencyName vừa gửi ticket hỗ trợ ${ticket.code}.",
            listOf(MailDetail("Đối tác", agencyName), MailDetail("Nội dung", preview(ticket.content))),
            "/admin/tickets",
        )
    }

    override fun handlerReplied(
        to: SupportMailRecipient,
        ticket: SupportTicket,
        hotelName: String?,
        message: SupportTicketMessage,
    ) = send(
        to,
        "Ticket ${ticket.code} có phản hồi mới",
        "Ticket của bạn có phản hồi mới",
        "Bộ phận hỗ trợ vừa phản hồi ticket ${ticket.code}${hotelName?.let { " của khách sạn $it" }.orEmpty()}.",
        listOf(MailDetail("Phản hồi", preview(message.content))),
        path(ticket),
    )

    override fun statusChanged(
        to: SupportMailRecipient,
        ticket: SupportTicket,
        hotelName: String?,
    ) {
        val done = ticket.status == TicketStatus.COMPLETED
        val about = "Ticket ${ticket.code}${hotelName?.let { " của khách sạn $it" }.orEmpty()}"
        send(
            to,
            "Ticket ${ticket.code} ${if (done) "đã hoàn tất" else "đã được tiếp nhận"}",
            "Trạng thái ticket đã thay đổi",
            if (done) "$about đã được xử lý xong." else "$about đã được tiếp nhận và đang được xử lý.",
            listOf(MailDetail("Trạng thái", if (done) "Đã hoàn tất" else "Đã tiếp nhận")),
            path(ticket),
        )
    }

    private fun send(
        to: SupportMailRecipient,
        subject: String,
        heading: String,
        body: String,
        details: List<MailDetail>,
        path: String,
    ) = mailer.send(
        notices.compose(
            to = to.email,
            name = to.name,
            subject = subject,
            heading = heading,
            paragraphs = listOf(body),
            details = details,
            actionLabel = "Xem ticket",
            consolePath = path,
        ),
    )

    private fun path(ticket: SupportTicket) = if (ticket.raisedByAgency) "/provider/tickets" else "/owner/tickets"

    private fun preview(written: String) = if (written.length <= PREVIEW_LENGTH) written else written.take(PREVIEW_LENGTH).trimEnd() + "…"

    private companion object {
        const val PREVIEW_LENGTH = 300
    }
}
