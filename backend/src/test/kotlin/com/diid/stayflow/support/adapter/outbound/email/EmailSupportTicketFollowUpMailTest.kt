package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.testing.MailProbe
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class EmailSupportTicketFollowUpMailTest {
    private val probe = MailProbe()
    private val mail = EmailSupportTicketFollowUpMail(probe.mailer, probe.notices)
    private val now = Instant.parse("2026-10-30T03:00:00Z")
    private val owner = SupportMailRecipient("An", "owner@hotel.test")
    private val admins = listOf(SupportMailRecipient("A1", "a1@admin.test"), SupportMailRecipient("A2", "a2@admin.test"))
    private val hotelTicket =
        SupportTicket.open(
            "t1",
            "TK-1",
            "hotel",
            TicketSender(TicketSenderType.OWNER, "owner"),
            TicketCategory.BUG,
            "Đèn hỏng",
            HandlingParty.AGENCY,
            now,
        )
    private val agencyTicket = SupportTicket.openByAgency("t2", "TK-2", "agency", TicketCategory.SUPPORT, "Danh sách trống", now)

    @Test
    fun `an Agency ticket mails every Admin once with the Admin console page`() {
        mail.agencyTicketOpened(admins, agencyTicket, "Đại lý A")
        assertEquals(listOf("a1@admin.test", "a2@admin.test"), probe.recipients())
        assertTrue(probe.texts().all { it.contains("https://admin.example.test/console/admin/tickets") })
    }

    @Test
    fun `a handler reply reaches the Owner of a hotel ticket with a preview`() {
        val message = SupportTicketMessage("m1", "t1", TicketSender(TicketSenderType.AGENCY, "agency"), "Chúng tôi sẽ cử người sang.", now)
        mail.handlerReplied(owner, hotelTicket, "Sông Hàn", message)
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("Chúng tôi sẽ cử người sang."))
        assertTrue(text.contains("/owner/tickets"))
    }

    @Test
    fun `a status change on an Agency ticket points the Agency at its own ticket page`() {
        mail.statusChanged(SupportMailRecipient("Đại lý A", "agency@agency.test"), agencyTicket, null)
        assertEquals(listOf("agency@agency.test"), probe.recipients())
        assertTrue(probe.texts().single().contains("/provider/tickets"))
    }

    @Test
    fun `completion is worded as done`() {
        val done = hotelTicket.accept(now).complete(now)
        mail.statusChanged(owner, done, "Sông Hàn")
        assertTrue(probe.subjects().single().contains("hoàn tất"))
    }
}
