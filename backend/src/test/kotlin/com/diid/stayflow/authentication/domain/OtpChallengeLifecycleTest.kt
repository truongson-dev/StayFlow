package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class OtpChallengeLifecycleTest {
    private val now = Instant.parse("2026-09-05T12:00:30Z")
    private val account = Account(Subject(SubjectType.STAFF, "staff", "hotel"), "staff@example.test", "hash", true)
    private val policy = OtpChallengePolicy()

    private fun challenge(purpose: ChallengePurpose = ChallengePurpose.EMAIL_VERIFICATION) =
        policy.issue(
            "challenge",
            account,
            purpose,
            "secret-hash",
            "credential-binding",
            now,
            if (purpose ==
                ChallengePurpose.ACTION_VERIFICATION
            ) {
                VerificationScope.action("test.action", "hotel")
            } else {
                VerificationScope.Account
            },
        )

    private fun OtpChallenge.restore(
        attemptCount: Int = this.attemptCount,
        expiresAt: Instant = this.expiresAt,
        resendAvailableAt: Instant = this.resendAvailableAt,
        consumedAt: Instant? = this.consumedAt,
        invalidatedAt: Instant? = this.invalidatedAt,
        updatedAt: Instant = this.updatedAt,
        subject: Subject = this.subject,
        actionDigest: String? = this.actionDigest,
    ) = OtpChallenge.rehydrate(
        id,
        subject,
        purpose,
        secretHash,
        actionDigest,
        attemptCount,
        expiresAt,
        resendAvailableAt,
        consumedAt,
        invalidatedAt,
        createdAt,
        updatedAt,
        scope,
    )

    @Test fun `OTP secret material preserves six ASCII digits including leading zeros`() {
        for (code in listOf("000000", "004200", "123456", "999999")) {
            assertEquals("challenge:$code", policy.secretMaterial("challenge", code))
        }
        for (code in listOf("", "1234", "12345", "1234567", "12345678", "abcdef", "12a456", " 12345", "12345 ", "１２３４５６")) {
            assertThrows(IdentityAuthenticationException::class.java) { policy.secretMaterial("challenge", code) }
        }
        assertThrows(IdentityAuthenticationException::class.java) { policy.secretMaterial(" ", "004200") }
    }

    @Test fun `invalid construction cannot produce negative attempts reversed timestamps or unscoped OTP subjects`() {
        val valid = challenge()
        assertThrows(IllegalArgumentException::class.java) { valid.restore(attemptCount = -1) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(expiresAt = now) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(resendAvailableAt = now.minusNanos(1)) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(consumedAt = now.minusNanos(1)) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(invalidatedAt = now.minusNanos(1)) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(updatedAt = now.minusNanos(1)) }
        assertThrows(IllegalArgumentException::class.java) { Subject(SubjectType.STAFF, "staff", null) }
        assertThrows(IllegalArgumentException::class.java) { valid.restore(subject = Subject(SubjectType.GUEST, "reservation", "hotel")) }
    }

    @Test fun `every password account type can hold sign in and action OTP while Guest holds none`() {
        val subjects =
            listOf(
                Subject(SubjectType.STAFF, "staff", "hotel"),
                Subject(SubjectType.OWNER, "owner", null),
                Subject(SubjectType.AGENCY, "agency", null),
                Subject(SubjectType.ADMIN, "admin", null),
                Subject(SubjectType.GUEST, "reservation", "hotel"),
            )
        for (subject in subjects) {
            for (purpose in ChallengePurpose.entries) {
                val allowed = subject.type != SubjectType.GUEST
                assertEquals(allowed, runCatching { challenge(purpose).restore(subject = subject) }.isSuccess, "${subject.type} $purpose")
            }
        }
    }

    @Test fun `wrong attempts produce immutable rejection state and fifth failure makes valid OTP unusable`() {
        val original = challenge()
        var current = original
        repeat(OtpChallenge.MAX_ATTEMPTS) { index ->
            val outcome = current.attempt(ChallengePurpose.EMAIL_VERIFICATION, false, true, now.plusSeconds(index.toLong()))
            assertFalse(outcome.accepted)
            assertEquals(index + 1, outcome.challenge.attemptCount)
            current = outcome.challenge
        }
        assertEquals(0, original.attemptCount)
        assertNotNull(current.invalidatedAt)
        assertFalse(current.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, now.plusSeconds(6)).accepted)
    }

    @Test fun `successful consumption is single use and exact expiry purpose and credential binding are enforced`() {
        val original = challenge()
        val accepted = original.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, now.plusSeconds(1))
        assertTrue(accepted.accepted)
        assertEquals(now.plusSeconds(1), accepted.challenge.consumedAt)
        assertFalse(accepted.challenge.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, now.plusSeconds(2)).accepted)
        assertFalse(original.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, original.expiresAt).accepted)
        assertFalse(original.attempt(ChallengePurpose.PASSWORD_RESET, true, true, now).accepted)
        val changedCredential = original.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, false, now)
        assertFalse(changedCredential.accepted)
        assertEquals(now, changedCredential.challenge.invalidatedAt)
        assertFalse(original.attempt(ChallengePurpose.EMAIL_VERIFICATION, true, true, now.minusNanos(1)).accepted)
    }

    @Test fun `action binding includes canonical email and credential hash with unambiguous framing`() {
        val original = policy.actionMaterial(account)
        assertEquals(original, policy.actionMaterial(account.copy(email = " STAFF@EXAMPLE.TEST ")))
        assertNotEquals(original, policy.actionMaterial(account.copy(email = "other@example.test")))
        assertNotEquals(original, policy.actionMaterial(account.copy(passwordHash = "new-hash")))
        assertNotEquals(
            policy.resetRequestMaterial("a:b", "c@example.test", now),
            policy.resetRequestMaterial("a", "b:c@example.test", now),
        )
    }

    @Test fun `cooldown reuses only a pending unexpired challenge with the current action binding`() {
        val original = (1..2).fold(challenge()) { state, _ -> state.attempt(state.purpose, false, true, now).challenge }
        assertEquals(original, original.reuseDuringCooldown(true, now.plusSeconds(1)))
        val unusable =
            listOf(
                original.invalidate(now),
                (1..OtpChallenge.MAX_ATTEMPTS).fold(original) { state, _ -> state.attempt(state.purpose, false, true, now).challenge },
                original.restore(expiresAt = now.plusSeconds(1)),
                original.restore(actionDigest = null),
            )
        for (state in unusable) {
            val failure =
                assertThrows(OtpCooldownException::class.java) {
                    state.reuseDuringCooldown(true, now.plusSeconds(2))
                }
            assertEquals(original.resendAvailableAt, failure.retryAt)
            assertEquals(58L, failure.retryAfterSeconds)
        }
        assertThrows(OtpCooldownException::class.java) { original.reuseDuringCooldown(false, now) }
        assertEquals(2, original.attemptCount)
    }

    @Test fun `cooldown rounds fractional retry seconds up and permits issuance at the deadline`() {
        val pending = challenge()
        val failure =
            assertThrows(OtpCooldownException::class.java) {
                pending.reuseDuringCooldown(false, pending.resendAvailableAt.minusNanos(1))
            }
        assertEquals(1L, failure.retryAfterSeconds)
        assertNull(pending.reuseDuringCooldown(false, pending.resendAvailableAt))
        assertNull(pending.reuseDuringCooldown(false, pending.resendAvailableAt.plusSeconds(1)))
    }

    @Test fun `a consumed code allows a new one immediately for every purpose except the minute bucketed reset`() {
        for (purpose in listOf(
            ChallengePurpose.EMAIL_VERIFICATION,
            ChallengePurpose.ACTION_VERIFICATION,
            ChallengePurpose.PASSWORD_RESET_LINK,
        )) {
            val consumed = challenge(purpose).attempt(purpose, true, true, now).challenge
            assertTrue(consumed.resendAllowed(now), purpose.name)
            assertNull(consumed.reuseDuringCooldown(true, now), purpose.name)
            assertNull(consumed.reuseDuringCooldown(false, now.plusSeconds(1)), purpose.name)
        }
        val reset = challenge(ChallengePurpose.PASSWORD_RESET).attempt(ChallengePurpose.PASSWORD_RESET, true, true, now).challenge
        assertFalse(reset.resendAllowed(now))
        assertThrows(OtpCooldownException::class.java) { reset.reuseDuringCooldown(true, now) }
    }

    @Test fun `a code locked by attempts or invalidated still waits for the cooldown`() {
        val locked =
            (1..OtpChallenge.MAX_ATTEMPTS).fold(
                challenge(),
            ) { state, _ -> state.attempt(state.purpose, false, true, now).challenge }
        for (state in listOf(locked, challenge().invalidate(now))) {
            assertFalse(state.resendAllowed(now))
            assertThrows(OtpCooldownException::class.java) { state.reuseDuringCooldown(true, now) }
        }
    }

    @Test fun `resend policies retain fixed verification cooldown and enumeration safe reset minute bucket`() {
        val verification = challenge()
        val reset = challenge(ChallengePurpose.PASSWORD_RESET)
        assertFalse(verification.resendAllowed(now.plusSeconds(59)))
        assertTrue(verification.resendAllowed(now.plusSeconds(60)))
        assertFalse(reset.resendAllowed(now.plusSeconds(29)))
        assertTrue(reset.resendAllowed(now.plusSeconds(30)))
        assertEquals(
            policy.resetRequestMaterial("hotel", account.email, now),
            policy.resetRequestMaterial("hotel", account.email, now.plusSeconds(29)),
        )
        assertNotEquals(
            policy.resetRequestMaterial("hotel", account.email, now),
            policy.resetRequestMaterial("hotel", account.email, now.plusSeconds(30)),
        )
        assertThrows(IdentityAuthenticationException::class.java) {
            policy.issue(
                "id",
                account.copy(active = false),
                ChallengePurpose.EMAIL_VERIFICATION,
                "hash",
                "binding",
                now,
                VerificationScope.Account,
            )
        }
    }
}
