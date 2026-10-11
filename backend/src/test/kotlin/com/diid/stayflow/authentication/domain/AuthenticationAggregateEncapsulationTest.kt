package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.OtpChallengePersistenceMapper
import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.RefreshSessionPersistenceMapper
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class AuthenticationAggregateEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val subject = Subject(SubjectType.STAFF, "staff", "hotel")

    @Test fun `lifecycle aggregates expose no state constructor copy or setters`() {
        for (type in listOf(OtpChallenge::class.java, RefreshSession::class.java)) {
            assertTrue(type.constructors.filterNot { it.isSynthetic }.isEmpty(), type.name)
            assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("copy$") || it.name.startsWith("set") }, type.name)
            assertTrue(
                type.declaredFields
                    .filterNot { it.isSynthetic || Modifier.isStatic(it.modifiers) }
                    .all { Modifier.isPrivate(it.modifiers) && Modifier.isFinal(it.modifiers) },
                type.name,
            )
        }
    }

    @Test fun `OTP mapper preserves failed consumed invalidated and legacy unbound history by value`() {
        val mapper = OtpChallengePersistenceMapper()
        val issued =
            OtpChallenge.issue(
                "otp",
                subject,
                ChallengePurpose.EMAIL_VERIFICATION,
                "hash",
                "binding",
                now,
                now.plusSeconds(10),
                now.plusSeconds(60),
                scope = VerificationScope.Account,
            )
        val failed = issued.attempt(issued.purpose, false, true, now.plusSeconds(1)).challenge
        val consumed = failed.attempt(failed.purpose, true, true, now.plusSeconds(2)).challenge
        val invalidated = failed.invalidate(now.plusSeconds(20))
        val legacy =
            OtpChallenge.rehydrate(
                "legacy",
                subject,
                issued.purpose,
                "hash",
                null,
                7,
                issued.expiresAt,
                issued.resendAvailableAt,
                null,
                now.plusSeconds(20),
                now,
                now.plusSeconds(20),
                scope = VerificationScope.Account,
            )
        for (state in listOf(issued, failed, consumed, invalidated, legacy)) {
            val restored = mapper.toDomain(mapper.toEntity(state))
            assertNotSame(state, restored)
            assertEquals(state, restored)
            assertEquals(state.hashCode(), restored.hashCode())
            assertFalse(restored.attempt(restored.purpose, true, true, restored.expiresAt).accepted)
        }
        assertNotEquals(issued, failed)
        assertNotEquals(failed, consumed)
        assertNotEquals(consumed, invalidated)
        assertEquals(0, issued.attemptCount)
        assertNull(issued.consumedAt)
        assertEquals(1, consumed.attemptCount)
    }

    @Test fun `refresh mapper preserves rotation revocation original creation`() {
        val mapper = RefreshSessionPersistenceMapper()
        val issued =
            RefreshSession.issue(
                "session",
                subject,
                "jti",
                "family",
                "hash",
                now,
            )
        val rotated = issued.rotate("replacement", now.plusSeconds(1))
        val revoked = rotated.revoke(now.plusSeconds(20))
        val historical =
            RefreshSession.rehydrate(
                issued.id,
                subject,
                issued.refreshJti,
                issued.familyId,
                issued.tokenHash,
                now,
                revoked.rotatedAt,
                revoked.revokedAt,
                revoked.replacedByJti,
                now.minusSeconds(10),
                revoked.updatedAt,
            )
        for (state in listOf(issued, rotated, revoked, historical)) {
            val restored = mapper.toDomain(mapper.toEntity(state))
            assertNotSame(state, restored)
            assertEquals(state, restored)
            assertEquals(state.hashCode(), restored.hashCode())
        }
        assertNotEquals(issued, rotated)
        assertNotEquals(rotated, revoked)
        assertNotEquals(revoked, historical)
        assertNull(issued.rotatedAt)
        assertThrows(IllegalArgumentException::class.java) { issued.rotate(issued.refreshJti, now) }
        assertThrows(IllegalArgumentException::class.java) { issued.rotate("", now) }
        assertThrows(IdentityAuthenticationException::class.java) { revoked.requireUsable(now.plusSeconds(2)) }
    }
}
