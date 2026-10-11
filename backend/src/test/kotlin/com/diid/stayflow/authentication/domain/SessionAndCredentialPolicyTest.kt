package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.RefreshCredential
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.authentication.domain.service.SessionPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

class SessionAndCredentialPolicyTest {
    private val now = Instant.parse("2026-09-05T12:00:00Z")
    private val account = Account(Subject(SubjectType.STAFF, "staff", "hotel"), "staff@example.test", "hash", true)
    private val policy = SessionPolicy()

    private fun session() = policy.issue(account, "id", "jti", "family", "hash", now)

    private fun RefreshSession.restore(
        subject: Subject = this.subject,
        rotatedAt: Instant? = this.rotatedAt,
        revokedAt: Instant? = this.revokedAt,
        replacedByJti: String? = this.replacedByJti,
    ) = RefreshSession.rehydrate(
        id,
        subject,
        refreshJti,
        familyId,
        tokenHash,
        issuedAt,
        rotatedAt,
        revokedAt,
        replacedByJti,
        createdAt,
        updatedAt,
    )

    @Test fun `refresh construction rejects guest sessions reversed chronology and incomplete rotation`() {
        val current = session()
        assertThrows(IllegalArgumentException::class.java) { current.restore(subject = Subject(SubjectType.GUEST, "reservation", "hotel")) }
        assertThrows(IllegalArgumentException::class.java) { current.restore(rotatedAt = now.minusNanos(1), replacedByJti = "next") }
        assertThrows(IllegalArgumentException::class.java) { current.restore(revokedAt = now.minusNanos(1)) }
        assertThrows(IllegalArgumentException::class.java) { current.restore(rotatedAt = now) }
        assertThrows(IllegalArgumentException::class.java) { current.restore(replacedByJti = "next") }
        assertThrows(IllegalArgumentException::class.java) { Subject(SubjectType.OWNER, "owner", "hotel") }
    }

    @Test fun `rotation denies refresh reuse while in-flight access survives until expiry or revocation`() {
        val original = session()
        val grant = policy.accessGrant(original, now)
        assertEquals(now.plusSeconds(900), grant.expiresAt)
        val rotated = original.rotate("replacement", now.plusSeconds(1))
        assertTrue(rotated.isReplay())
        assertThrows(IdentityAuthenticationException::class.java) { rotated.rotate("third", now.plusSeconds(2)) }
        assertEquals(rotated, rotated.requireAccess(grant, now.plusSeconds(2)))
        assertThrows(IdentityAuthenticationException::class.java) { rotated.requireAccess(grant, grant.expiresAt) }
        assertThrows(IdentityAuthenticationException::class.java) {
            rotated.revoke(now.plusSeconds(2)).requireAccess(grant, now.plusSeconds(3))
        }
        val revoked = original.revoke(now.plusSeconds(1))
        assertEquals(revoked, revoked.revoke(now.plusSeconds(2)))
        assertThrows(IdentityAuthenticationException::class.java) { revoked.requireUsable(now.plusSeconds(2)) }
        assertThrows(IdentityAuthenticationException::class.java) {
            original.requireAccess(grant.copy(subject = Subject(SubjectType.STAFF, "other", "hotel")), now)
        }
        assertThrows(IdentityAuthenticationException::class.java) { original.requireAccess(grant.copy(sessionId = "other"), now) }
    }

    @Test fun `persistent login survives long inactivity but access stays short and revocation still ends login`() {
        val persistent = policy.issue(account, "id", "jti", "family", "hash", now)
        val later = now.plus(Duration.ofDays(400))
        assertEquals(persistent, persistent.requireUsable(later))
        assertEquals(later.plusSeconds(900), policy.accessGrant(persistent, later).expiresAt)
        assertThrows(IdentityAuthenticationException::class.java) { persistent.revoke(later).requireUsable(later) }
    }

    @Test fun `guest access requires live reservation room and accommodation availability`() {
        val guest = GuestAccess(Subject(SubjectType.GUEST, "reservation", "hotel"), now.plusSeconds(20), true, true, "Hotel", "101")
        assertEquals(guest, guest.requireActive(now))
        assertThrows(IdentityAuthenticationException::class.java) { guest.requireActive(guest.expiresAt) }
        assertThrows(IdentityAuthenticationException::class.java) { guest.copy(roomActive = false).requireActive(now) }
        assertThrows(IdentityAuthenticationException::class.java) { guest.copy(accommodationAvailable = false).requireActive(now) }
        assertThrows(IdentityAuthenticationException::class.java) { account.copy(active = false).requireActive() }
        assertThrows(IdentityAuthenticationException::class.java) { account.copy(accommodationAvailable = false).requireActive() }
    }

    @Test fun `credential policy owns normalized email account kinds scope and password bounds`() {
        val credentials = CredentialPolicy()
        assertEquals("staff@example.test", credentials.normalizeEmail("  STAFF@EXAMPLE.TEST  "))
        assertEquals(SubjectType.STAFF, credentials.accountType("STAFF", "hotel"))
        assertThrows(IdentityAuthenticationException::class.java) { credentials.accountType("invented", "hotel") }
        assertThrows(IdentityAuthenticationException::class.java) { credentials.accountType("GUEST", "hotel") }
        assertEquals(SubjectType.STAFF, credentials.accountType("STAFF", null))
        assertThrows(IdentityAuthenticationException::class.java) { credentials.accountType("OWNER", "hotel") }
        assertThrows(IdentityAuthenticationException::class.java) { credentials.requireNewPassword("x".repeat(11)) }
        assertThrows(IdentityAuthenticationException::class.java) { credentials.requireNewPassword("x".repeat(129)) }
        listOf("ab123", "abcdef", "123456", "      ", "abc12!").forEach { value ->
            if (value == "abc12!") {
                credentials.requireNewPassword(value)
            } else {
                assertThrows(IdentityAuthenticationException::class.java) { credentials.requireNewPassword(value) }
            }
        }
        credentials.requireSignInPassword("legacy")
        credentials.requireNewPassword("abc123")
        credentials.requireNewPassword("x".repeat(127) + "1")
        assertThrows(IdentityAuthenticationException::class.java) { RefreshCredential.parse("malformed") }
        assertEquals("jti.secret", RefreshCredential.parse("jti.secret").encoded())
    }
}
