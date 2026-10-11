package com.diid.stayflow.support

import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestCancelReason
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.service.TrialRequestPolicy
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class TrialRequestDomainTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")

    private fun request(note: String? = null) =
        TrialRequest.submit("id", "TR-1", " An ", "0901", "an@example.test", " Demo ", note, "vi", now)

    private fun failure(block: () -> Unit) = assertThrows(SupportFailure::class.java, block).kind

    @Test fun `submission trims fields drops blank note and starts open without an Agency`() {
        val open = request("  ")
        assertEquals("An", open.fullName)
        assertEquals("Demo", open.need)
        assertNull(open.note)
        assertEquals(TrialRequestStatus.OPEN, open.status)
        assertNull(open.claimedByAgencyId)
        assertNull(open.claimedAt)
        assertEquals("Ghi chú", request(" Ghi chú ").note)
        assertEquals("vi", open.language)
    }

    @Test fun `submission rejects blank fields invalid email and oversized values`() {
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure {
                TrialRequest.submit("id", "TR-1", " ", "0901", "an@example.test", "Demo", null, "vi", now)
            },
        )
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure {
                TrialRequest.submit("id", "TR-1", "An", "0901", "not-an-email", "Demo", null, "vi", now)
            },
        )
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure {
                TrialRequest.submit("id", "TR-1", "An", "0901", "a b@example.test", "Demo", null, "vi", now)
            },
        )
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { TrialRequest.submit("id", "TR-1", "A".repeat(121), "0901", "an@example.test", "Demo", null, "vi", now) },
        )
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { request("n".repeat(2001)) })
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { TrialRequest.submit("id", "TR-1", "An", "0901", "an@example.test", "Demo", null, "fr", now) },
        )
    }

    @Test fun `first claim wins and later claims conflict`() {
        val claimed = request().claim("agency-a", now.plusSeconds(1))
        assertEquals(TrialRequestStatus.CLAIMED, claimed.status)
        assertEquals("agency-a", claimed.claimedByAgencyId)
        assertEquals(now.plusSeconds(1), claimed.claimedAt)
        assertEquals(now.plusSeconds(1), claimed.updatedAt)
        assertEquals(now, claimed.createdAt)
        assertEquals(SupportFailureKind.CONFLICT, failure { claimed.claim("agency-b", now.plusSeconds(2)) })
        assertEquals(SupportFailureKind.CONFLICT, failure { claimed.claim("agency-a", now.plusSeconds(2)) })
    }

    @Test fun `completion requires a claim and closed requests are terminal`() {
        assertEquals(SupportFailureKind.CONFLICT, failure { request().complete(now) })
        val completed = request().claim("agency-a", now).complete(now.plusSeconds(1))
        assertEquals(TrialRequestStatus.COMPLETED, completed.status)
        assertEquals("agency-a", completed.claimedByAgencyId)
        assertEquals(SupportFailureKind.CONFLICT, failure { completed.cancel(TrialRequestCancelReason.INVALID, null, now) })
        assertEquals(SupportFailureKind.CONFLICT, failure { completed.claim("agency-b", now) })
        assertEquals(SupportFailureKind.CONFLICT, failure { completed.release(now) })
        val cancelled = request().cancel(TrialRequestCancelReason.UNREACHABLE, null, now)
        assertEquals(TrialRequestStatus.CANCELLED, cancelled.status)
        assertEquals(SupportFailureKind.CONFLICT, failure { cancelled.cancel(TrialRequestCancelReason.UNREACHABLE, null, now) })
        assertEquals(SupportFailureKind.CONFLICT, failure { cancelled.complete(now) })
    }

    @Test fun `cancelling a claimed request keeps the Agency for history`() {
        val cancelled = request().claim("agency-a", now).cancel(TrialRequestCancelReason.NO_LONGER_NEEDED, null, now.plusSeconds(1))
        assertEquals(TrialRequestStatus.CANCELLED, cancelled.status)
        assertEquals("agency-a", cancelled.claimedByAgencyId)
    }

    @Test fun `cancelling records the reason and a trimmed note that OTHER requires`() {
        val unreachable = request().cancel(TrialRequestCancelReason.UNREACHABLE, "  ", now)
        assertEquals(TrialRequestCancelReason.UNREACHABLE, unreachable.cancelReason)
        assertNull(unreachable.cancelNote)
        val other = request().cancel(TrialRequestCancelReason.OTHER, " Khách đổi số ", now)
        assertEquals(TrialRequestCancelReason.OTHER, other.cancelReason)
        assertEquals("Khách đổi số", other.cancelNote)
        assertEquals(SupportFailureKind.INVALID_INPUT, failure { request().cancel(TrialRequestCancelReason.OTHER, " ", now) })
        assertEquals(
            SupportFailureKind.INVALID_INPUT,
            failure { request().cancel(TrialRequestCancelReason.INVALID, "n".repeat(501), now) },
        )
        assertEquals("n".repeat(500), request().cancel(TrialRequestCancelReason.INVALID, "n".repeat(500), now).cancelNote)
        // Only an invalid or spam request skips the visitor's mail.
        assertEquals(
            listOf(TrialRequestCancelReason.INVALID),
            TrialRequestCancelReason.entries.filterNot { it.mailsVisitor },
        )
    }

    @Test fun `phone and email keys ignore formatting and the Vietnamese country prefix`() {
        for (phone in listOf("0901000001", "090 100 0001", "090.100.0001", "(090) 100-0001", "+84 901 000 001", "0084901000001")) {
            assertEquals("0901000001", TrialRequest.phoneKey(phone), phone)
        }
        assertEquals("+82101234567", TrialRequest.phoneKey("+82 10-1234-567"))
        // Nothing but separators keeps the trimmed text rather than an empty key.
        assertEquals("--", TrialRequest.phoneKey(" -- "))
        assertEquals("an@example.test", TrialRequest.emailKey(" An@Example.TEST "))
        assertEquals("0901", request().phoneKey)
    }

    @Test fun `only open and claimed requests are active`() {
        val open = request()
        val claimed = open.claim("agency-a", now)
        assertEquals(true, open.active)
        assertEquals(true, claimed.active)
        assertEquals(false, claimed.complete(now).active)
        assertEquals(false, open.cancel(TrialRequestCancelReason.INVALID, null, now).active)
    }

    @Test fun `release returns a claimed request to the open pool`() {
        val released = request().claim("agency-a", now).release(now.plusSeconds(1))
        assertEquals(TrialRequestStatus.OPEN, released.status)
        assertNull(released.claimedByAgencyId)
        assertNull(released.claimedAt)
        assertDoesNotThrow { released.claim("agency-b", now.plusSeconds(2)) }
        assertEquals(SupportFailureKind.CONFLICT, failure { request().release(now) })
    }

    @Test fun `only Admin or the claiming Agency handles a request`() {
        val policy = TrialRequestPolicy()
        val claimed = request().claim("agency-a", now)
        assertDoesNotThrow { policy.requireHandler(TicketSender(TicketSenderType.AGENCY, "agency-a"), claimed) }
        assertDoesNotThrow { policy.requireHandler(TicketSender(TicketSenderType.ADMIN, "admin"), claimed) }
        assertEquals(
            SupportFailureKind.FORBIDDEN,
            failure { policy.requireHandler(TicketSender(TicketSenderType.AGENCY, "agency-b"), claimed) },
        )
        assertEquals(
            SupportFailureKind.FORBIDDEN,
            failure { policy.requireHandler(TicketSender(TicketSenderType.AGENCY, "agency-a"), request()) },
        )
        assertEquals(
            SupportFailureKind.FORBIDDEN,
            failure { policy.requireHandler(TicketSender(TicketSenderType.OWNER, "owner"), claimed) },
        )
        assertEquals(SupportFailureKind.FORBIDDEN, failure { policy.requireClaimant(TicketSender(TicketSenderType.ADMIN, "admin")) })
        assertEquals(SupportFailureKind.FORBIDDEN, failure { policy.requireAdmin(TicketSender(TicketSenderType.AGENCY, "agency-a")) })
        assertEquals(SupportFailureKind.FORBIDDEN, failure { policy.requirePlatform(TicketSender(TicketSenderType.STAFF, "staff")) })
        assertDoesNotThrow { policy.requirePlatform(TicketSender(TicketSenderType.AGENCY, "agency-a")) }
    }
}
