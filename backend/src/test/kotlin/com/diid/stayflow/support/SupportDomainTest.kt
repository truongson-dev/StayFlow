package com.diid.stayflow.support

import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportMessageAudience
import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketCode
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TicketStatus
import com.diid.stayflow.support.domain.service.SupportAccessPolicy
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class SupportDomainTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")

    private fun ticket() =
        SupportTicket.open(
            "id",
            "code",
            "hotel",
            TicketSender(TicketSenderType.STAFF, "staff"),
            TicketCategory.USAGE,
            "Help",
            HandlingParty.AGENCY,
            now,
        )

    @Test fun `private message scope requires a matching author and a valid organization`() {
        assertThrows(SupportFailure::class.java) { SupportMessageVisibility(SupportMessageAudience.AGENCY) }
        assertThrows(SupportFailure::class.java) { SupportMessageVisibility(SupportMessageAudience.PUBLIC, "org") }
        assertThrows(SupportFailure::class.java) { SupportMessageVisibility(SupportMessageAudience.ADMIN, "org") }
        val agencyScope = SupportMessageVisibility(SupportMessageAudience.AGENCY, "org")
        assertThrows(SupportFailure::class.java) {
            SupportTicketMessage("id", "ticket", TicketSender(TicketSenderType.OWNER, "owner"), "private", now, agencyScope)
        }
        assertDoesNotThrow {
            SupportTicketMessage("id", "ticket", TicketSender(TicketSenderType.AGENCY, "member"), "private", now, agencyScope)
        }
    }

    @Test fun `transfer preserves category sender and lifecycle and completion is terminal`() {
        val accepted = ticket().accept(now.plusSeconds(1))
        val transferred = accepted.transfer(HandlingParty.ADMIN, now.plusSeconds(2))
        assertEquals(TicketStatus.ACCEPTED, transferred.status)
        assertEquals(TicketCategory.USAGE, transferred.category)
        assertEquals(accepted.id, transferred.id)
        assertEquals(accepted.sender, transferred.sender)
        assertThrows(SupportFailure::class.java) { ticket().complete(now) }
        assertThrows(
            SupportFailure::class.java,
        ) { transferred.complete(now.plusSeconds(3)).transfer(HandlingParty.AGENCY, now.plusSeconds(4)) }
    }

    @Test fun `only the current handling party may process the ticket`() {
        val policy = SupportAccessPolicy()
        assertThrows(SupportFailure::class.java) { policy.requireHandler(TicketSender(TicketSenderType.AGENCY, "a"), HandlingParty.ADMIN) }
        assertThrows(SupportFailure::class.java) { policy.requireHandler(TicketSender(TicketSenderType.OWNER, "o"), HandlingParty.AGENCY) }
        assertDoesNotThrow { policy.requireHandler(TicketSender(TicketSenderType.ADMIN, "d"), HandlingParty.ADMIN) }
    }

    @Test fun `staff share hotel tickets while other hotels and agencies are isolated`() {
        val policy = SupportAccessPolicy()
        assertDoesNotThrow {
            policy.requireRead(
                TicketSender(TicketSenderType.STAFF, "another-staff"),
                "hotel",
                "hotel",
                "owner",
                "agency",
            )
        }
        assertThrows(SupportFailure::class.java) {
            policy.requireRead(TicketSender(TicketSenderType.STAFF, "s"), "other", "hotel", "owner", "agency")
        }
        assertThrows(SupportFailure::class.java) {
            policy.requireRead(TicketSender(TicketSenderType.AGENCY, "old-agency"), null, "hotel", "owner", "agency")
        }
    }

    @Test fun `the first handler follows the hotel's agency and never the category`() {
        assertEquals(HandlingParty.AGENCY, HandlingParty.firstFor("agency"))
        assertEquals(HandlingParty.ADMIN, HandlingParty.firstFor(null))
        assertEquals(
            setOf(TicketCategory.BUG, TicketCategory.TECHNICAL, TicketCategory.USAGE, TicketCategory.FEEDBACK, TicketCategory.OTHER),
            TicketCategory.HOTEL,
        )
        assertThrows(SupportFailure::class.java) {
            SupportTicket.open(
                "id",
                "code",
                "hotel",
                TicketSender(TicketSenderType.AGENCY, "agency"),
                TicketCategory.OTHER,
                "x",
                HandlingParty.AGENCY,
                now,
            )
        }
    }

    @Test fun `an Agency ticket belongs to its Agency, uses the Agency catalog and stays with Admin`() {
        val ticket = SupportTicket.openByAgency("id", "code", "agency", TicketCategory.SUGGESTION, "  Idea  ", now)
        assertEquals(null, ticket.accommodationId)
        assertEquals("agency", ticket.agencyId)
        assertEquals(TicketSender(TicketSenderType.AGENCY, "agency"), ticket.sender)
        assertEquals(HandlingParty.ADMIN, ticket.handlingParty)
        assertEquals("Idea", ticket.content)
        assertEquals(
            setOf(TicketCategory.BUG, TicketCategory.FEEDBACK, TicketCategory.SUGGESTION, TicketCategory.SUPPORT),
            TicketCategory.AGENCY,
        )
        assertThrows(SupportFailure::class.java) { SupportTicket.openByAgency("id", "code", "agency", TicketCategory.USAGE, "x", now) }
        assertThrows(SupportFailure::class.java) {
            SupportTicket.open(
                "id",
                "code",
                "hotel",
                TicketSender(TicketSenderType.OWNER, "owner"),
                TicketCategory.SUPPORT,
                "x",
                HandlingParty.ADMIN,
                now,
            )
        }
        val failure = assertThrows(SupportFailure::class.java) { ticket.transfer(HandlingParty.AGENCY, now) }
        assertEquals("SUPPORT_TICKET_NOT_TRANSFERABLE", failure.code)
        val completed = ticket.accept(now).complete(now)
        assertEquals(TicketStatus.COMPLETED, completed.status)
    }

    @Test fun `only the sending Agency speaks for an Agency ticket and only it and Admin can read it`() {
        val ticket = SupportTicket.openByAgency("id", "code", "agency", TicketCategory.BUG, "x", now)
        assertEquals(true, ticket.isRequesterSide(TicketSender(TicketSenderType.AGENCY, "agency")))
        assertEquals(false, ticket.isRequesterSide(TicketSender(TicketSenderType.AGENCY, "other")))
        assertEquals(false, ticket.isRequesterSide(TicketSender(TicketSenderType.ADMIN, "admin")))
        assertEquals(true, ticket().isRequesterSide(TicketSender(TicketSenderType.OWNER, "owner")))
        assertEquals(false, ticket().isRequesterSide(TicketSender(TicketSenderType.AGENCY, "agency")))
        val policy = SupportAccessPolicy()
        assertDoesNotThrow { policy.requireAgencyTicketRead(TicketSender(TicketSenderType.AGENCY, "agency"), "agency") }
        assertDoesNotThrow { policy.requireAgencyTicketRead(TicketSender(TicketSenderType.ADMIN, "admin"), "agency") }
        listOf(
            TicketSender(TicketSenderType.AGENCY, "other"),
            TicketSender(TicketSenderType.OWNER, "owner"),
            TicketSender(TicketSenderType.STAFF, "staff"),
        ).forEach { sender ->
            val failure = assertThrows(SupportFailure::class.java) { policy.requireAgencyTicketRead(sender, "agency") }
            assertEquals("SUPPORT_NOT_FOUND", failure.code)
        }
    }

    @Test fun `ticket codes read TK, the two-digit year and a four-digit counter that widens past 9999`() {
        val prefix = SupportTicketCode.prefix(java.time.LocalDate.parse("2026-01-01"))
        assertEquals("TK26-", prefix)
        assertEquals("TK26-0001", SupportTicketCode.of(prefix, 1))
        assertEquals("TK26-10000", SupportTicketCode.of(prefix, 10_000))
        assertEquals("TK00-", SupportTicketCode.prefix(java.time.LocalDate.parse("2100-06-30")))
    }
}
