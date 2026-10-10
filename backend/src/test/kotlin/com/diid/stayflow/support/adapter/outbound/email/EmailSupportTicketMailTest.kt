package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.bootstrap.config.LocalizationConfiguration
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.SmtpMailTransport
import com.diid.stayflow.shared.testing.CapturingMailSender
import com.diid.stayflow.shared.testing.CapturingMailSender.Companion.bodies
import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import jakarta.mail.Message
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class EmailSupportTicketMailTest {
    private val now = Instant.parse("2026-10-29T03:00:00Z")
    private val contents =
        SupportTicketMailContents(
            LocalizationConfiguration().messageSource(),
            "https://room.example.test/console/",
            "https://admin.example.test/console/",
            "https://room.example.test/landing-page",
        )
    private val layout = MailLayout("https://room.example.test/api/support/mail/stayflow-logo.png")
    private val hotel = SupportAccommodation("hotel 1", "owner", "agency", false, "Asia/Ho_Chi_Minh", "Sông <Hàn>")
    private val agencyDesk = SupportMailRecipient("Đại lý <A>", "agency-a@agency.test")
    private val adminA = SupportMailRecipient("An", "admin-a@admin.test")
    private val adminB = SupportMailRecipient("Bình", "admin-b@admin.test")

    private fun mail(
        sender: CapturingMailSender?,
        from: String = "noreply@stayflow.test",
    ) = EmailSupportTicketMail(AfterCommitMailer(SmtpMailTransport(sender, from), { it.run() }, pause = {}), contents, layout)

    private fun ticket(
        party: HandlingParty,
        category: TicketCategory = TicketCategory.BUG,
        content: String = "Thang máy <kẹt> tầng 3",
    ) = SupportTicket.open("t-1", "TK26-0007", hotel.id, TicketSender(TicketSenderType.OWNER, "owner"), category, content, party, now)

    private fun MimeMessage.to() = (getRecipients(Message.RecipientType.TO).single() as InternetAddress).address

    private fun MimeMessage.html() = bodies(this).getValue("text/html")

    private fun MimeMessage.text() = bodies(this).getValue("text/plain")

    @Test fun `a new ticket tells the Agency in Vietnamese with the hotel, category, preview and its Console link`() {
        val sender = CapturingMailSender()
        mail(sender).opened(ticket(HandlingParty.AGENCY), hotel, listOf(agencyDesk))
        val message = sender.messages.single()
        val from = message.from.single() as InternetAddress
        assertEquals("noreply@stayflow.test", from.address)
        assertEquals("StayFlow", from.personal)
        assertEquals("agency-a@agency.test", message.to())
        assertEquals("[StayFlow] Ticket hỗ trợ mới TK26-0007 từ Sông <Hàn>", message.subject)
        val text = message.text()
        assertTrue(text.contains("Kính gửi Quý đại lý Đại lý <A>,"), text)
        assertTrue(text.contains("- Mã ticket: TK26-0007"), text)
        assertTrue(text.contains("- Khách sạn: Sông <Hàn>"), text)
        assertTrue(text.contains("- Phân loại: Báo lỗi"), text)
        assertTrue(text.contains("- Nội dung: Thang máy <kẹt> tầng 3"), text)
        assertTrue(text.contains("Mở ticket trong StayFlow Console: https://room.example.test/console/provider/tickets/hotel%201/t-1"), text)
        assertTrue(text.contains("Quý đại lý vui lòng không phản hồi trực tiếp email này."), text)
        val html = message.html()
        assertTrue(html.contains("href=\"https://room.example.test/console/provider/tickets/hotel%201/t-1\""), html)
        assertTrue(html.contains("Thang máy &lt;kẹt&gt; tầng 3"), html)
        assertFalse(html.contains("<kẹt>"))
    }

    @Test fun `every Admin gets its own mail linking to the Admin Console and none sees another's address`() {
        val sender = CapturingMailSender()
        mail(sender).opened(ticket(HandlingParty.ADMIN), hotel, listOf(adminA, adminB))
        assertEquals(listOf("admin-a@admin.test", "admin-b@admin.test"), sender.messages.map { it.to() })
        for (message in sender.messages) {
            assertEquals(1, message.allRecipients.size)
            assertTrue(message.text().contains("https://admin.example.test/console/admin/tickets/hotel%201/t-1"), message.text())
            assertFalse(message.text().contains("Quý đại lý"), message.text())
        }
        assertTrue(sender.messages[1].text().contains("Kính gửi Bình,"))
    }

    @Test fun `a transfer to Admin and a hotel reply say what happened and quote only what was written`() {
        val sender = CapturingMailSender()
        val transferred = ticket(HandlingParty.ADMIN)
        mail(sender).transferred(transferred, hotel, listOf(adminA))
        val reply = SupportTicketMessage("m-1", "t-1", TicketSender(TicketSenderType.OWNER, "owner"), "Đã thử lại, vẫn lỗi.", now)
        mail(sender).replied(transferred, hotel, reply, listOf(adminA))
        val (move, answer) = sender.messages
        assertEquals("[StayFlow] Ticket TK26-0007 của Sông <Hàn> được chuyển cho quản trị viên", move.subject)
        assertTrue(move.text().contains("vừa được đại lý chuyển cho quản trị viên xử lý"), move.text())
        assertEquals("[StayFlow] Sông <Hàn> đã trả lời ticket TK26-0007", answer.subject)
        assertTrue(answer.text().contains("- Nội dung trả lời: Đã thử lại, vẫn lỗi."), answer.text())
        assertFalse(answer.text().contains("Thang máy"), answer.text())
    }

    @Test fun `a transfer to the Agency is worded for the Agency and links to its Console`() {
        val sender = CapturingMailSender()
        mail(sender).transferred(ticket(HandlingParty.AGENCY), hotel, listOf(agencyDesk))
        val move = sender.messages.single()
        assertEquals("agency-a@agency.test", move.to())
        assertEquals("[StayFlow] Ticket TK26-0007 của Sông <Hàn> được chuyển cho đại lý", move.subject)
        assertTrue(move.text().contains("Kính gửi Quý đại lý Đại lý <A>,"), move.text())
        assertTrue(move.text().contains("vừa được quản trị viên chuyển cho đại lý xử lý"), move.text())
        assertTrue(move.text().contains("https://room.example.test/console/provider/tickets/hotel%201/t-1"), move.text())
        assertFalse(move.text().contains("quản trị viên xử lý"), move.text())
    }

    @Test fun `a long preview is cut and every hotel category is worded in Vietnamese`() {
        val sender = CapturingMailSender()
        TicketCategory.HOTEL.forEach { mail(sender).opened(ticket(HandlingParty.ADMIN, it, "x".repeat(400)), hotel, listOf(adminA)) }
        assertEquals(TicketCategory.HOTEL.size, sender.messages.size)
        for (message in sender.messages) {
            val text = message.text()
            assertTrue(text.contains("x".repeat(300) + "…"), text)
            assertFalse(text.contains("x".repeat(301)), text)
            assertFalse(text.contains("support.ticket.mail"), text)
        }
    }

    @Test fun `one failed recipient does not stop the others and a missing transport never fails the ticket action`() {
        val sender =
            object : CapturingMailSender() {
                override fun doSend(
                    mimeMessages: Array<out MimeMessage>,
                    originalMessages: Array<out Any>?,
                ) {
                    if ((mimeMessages.single().getRecipients(Message.RecipientType.TO).single() as InternetAddress).address ==
                        "admin-a@admin.test"
                    ) {
                        throw org.springframework.mail.MailSendException("down")
                    }
                    super.doSend(mimeMessages, originalMessages)
                }
            }
        mail(sender).opened(ticket(HandlingParty.ADMIN), hotel, listOf(adminA, adminB))
        assertEquals(listOf("admin-b@admin.test"), sender.messages.map { it.to() })
        assertDoesNotThrow { mail(null).opened(ticket(HandlingParty.ADMIN), hotel, listOf(adminA)) }
    }
}
