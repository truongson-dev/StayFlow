package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

class GuestAccessWindowTest {
    @Test fun `current reservation data enforces start and end even for a token with no nbf`() {
        val start = Instant.parse("2026-09-12T14:00:00Z")
        val end = start.plusSeconds(3600)
        val access = GuestAccess(Subject(SubjectType.GUEST, "stay", "hotel"), end, true, true, "Hotel", "101", start)
        assertThrows<IdentityAuthenticationException> { access.requireActive(start.minusNanos(1)) }
        assertSame(access, access.requireActive(start))
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows<IdentityAuthenticationException> { access.requireActive(start.minusNanos(1)) }.code,
        )
        // R6-web-22: a stay that ended (checked out or past its departure) is told apart from any other refusal.
        assertEquals(
            IdentityAuthenticationException.STAY_ENDED,
            assertThrows<IdentityAuthenticationException> { access.requireActive(end) }.code,
        )
        assertEquals(
            IdentityAuthenticationException.STAY_ENDED,
            assertThrows<IdentityAuthenticationException> { access.copy(expiresAt = start.minusSeconds(60)).requireActive(start) }.code,
        )
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows<IdentityAuthenticationException> { access.copy(roomActive = false).requireActive(start) }.code,
        )
        assertSame(access.copy(startsAt = null).let { it.requireActive(start.minusSeconds(1)) }.subject, access.subject)
    }

    @Test fun `a token issued before the stay's latest check-in no longer opens it after a reversed check-in`() {
        val admitted = Instant.parse("2026-09-12T14:00:00.750Z")
        val access =
            GuestAccess(Subject(SubjectType.GUEST, "stay", "hotel"), admitted.plusSeconds(3600), true, true, "Hotel", "101")
                .copy(admittedAt = admitted)
        // JWT iat has whole seconds: a token minted in the check-in's own second still passes.
        assertSame(access, access.requireIssuedSinceAdmission(Instant.parse("2026-09-12T14:00:00Z")))
        assertSame(access, access.requireIssuedSinceAdmission(admitted.plusSeconds(5)))
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows<IdentityAuthenticationException> {
                access.requireIssuedSinceAdmission(Instant.parse("2026-09-12T13:59:59Z"))
            }.code,
        )
        assertThrows<IdentityAuthenticationException> { access.requireIssuedSinceAdmission(null) }
        // A stay with no desk check-in (PMS or legacy) keeps the window rules alone.
        assertSame(access.copy(admittedAt = null).let { it.requireIssuedSinceAdmission(null) }.subject, access.subject)
    }

    @Test fun `past its own expiry a guest token keeps access only for a guest still in house past check-out`() {
        val now = Instant.parse("2026-09-12T14:00:00Z")
        val tokenEnd = now.minusSeconds(60)
        val extended = GuestAccess(Subject(SubjectType.GUEST, "stay", "hotel"), now.plusSeconds(3600), true, true, "Hotel", "101")
        assertSame(extended, extended.requireActive(now, now.plusSeconds(1)))
        // An extended stay gets its guest a new QR: the old token's stay has ended (R6-web-22).
        assertEquals(
            IdentityAuthenticationException.STAY_ENDED,
            assertThrows<IdentityAuthenticationException> { extended.requireActive(now, tokenEnd) }.code,
        )
        // REQ-05: still in house past the planned check-out, the token of the planned stay keeps working.
        val overstay = extended.copy(expiresAt = now.plusSeconds(900), overstay = true)
        assertSame(overstay, overstay.requireActive(now, tokenEnd))
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows<IdentityAuthenticationException> { overstay.copy(roomActive = false).requireActive(now, tokenEnd) }.code,
        )
    }
}
