package com.diid.stayflow.authentication.adapter.outbound.security

import com.diid.stayflow.authentication.adapter.outbound.security.SecureCredentialSecrets
import com.diid.stayflow.authentication.adapter.outbound.security.SignedIdentityTokens
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.Date

class IdentityCredentialSecurityTest {
    private val now = Instant.parse("2026-09-05T12:00:00Z")
    private val accessKey = ByteArray(32) { 0x41 }
    private val guestKey = ByteArray(32) { 0x47 }
    private val tokens = readerAt(now)

    @Test
    fun `access roundtrip preserves session subject scope and expiration`() {
        for (type in listOf(SubjectType.OWNER, SubjectType.STAFF)) {
            val expected =
                AccessGrant(
                    "session-1",
                    Subject(
                        type,
                        "subject-1",
                        if (type ==
                            SubjectType.OWNER
                        ) {
                            null
                        } else {
                            "hotel-1"
                        },
                    ),
                    now.plusSeconds(60),
                )
            assertEquals(expected, tokens.readAccess(tokens.issueAccess(expected)))
        }
    }

    @Test
    fun `a changed payload cannot retain a valid signature`() {
        val original = accessToken()
        val parts = original.split('.').toMutableList()
        val payload =
            String(Base64.getUrlDecoder().decode(parts[1]), Charsets.UTF_8)
                .replace("hotel-1", "hotel-2")
        parts[1] = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.toByteArray(Charsets.UTF_8))
        assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(parts.joinToString(".")) }
    }

    @Test
    fun `access rejects a valid signature made with another key`() {
        assertThrows(IdentityAuthenticationException::class.java) {
            tokens.readAccess(signed(key = guestKey))
        }
    }

    @Test
    fun `access rejects another issuer audience or signing algorithm`() {
        val invalidTokens =
            listOf(
                signed { issuer("another-system") },
                signed { audience("another-api") },
                signed { audience(listOf("stayflow-api", "another-api")) },
                signed(key = ByteArray(64) { 0x41 }, algorithm = JWSAlgorithm.HS512),
            )
        invalidTokens.forEach { token ->
            assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(token) }
        }
    }

    @Test
    fun `expiration is exclusive at the exact boundary for human access while a guest token defers to its stay`() {
        val access = accessToken()
        val guest = guestToken()
        readerAt(now.plusSeconds(59)).readAccess(access)
        readerAt(now.plusSeconds(59)).readAccess(guest)
        for (instant in listOf(now.plusSeconds(60), now.plusSeconds(61))) {
            val reader = readerAt(instant)
            assertEquals(
                "AUTHENTICATION_FAILED",
                assertThrows(IdentityAuthenticationException::class.java) { reader.readAccess(access) }.code,
            )
            // REQ-05: a verified Guest token past its planned check-out is still read; authentication then asks the stay,
            // which only a guest still in house outlives, and answers STAY_ENDED otherwise (R6-web-22).
            val read = reader.readAccess(guest)
            assertTrue(read is GuestAccessGrant)
            assertEquals(now.plusSeconds(60), read.expiresAt)
        }
        val forged = guestToken().dropLast(2) + "AA"
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows(IdentityAuthenticationException::class.java) { readerAt(now.plusSeconds(61)).readAccess(forged) }.code,
        )
        assertEquals(
            "AUTHENTICATION_FAILED",
            assertThrows(IdentityAuthenticationException::class.java) {
                readerAt(now.plusSeconds(61)).readAccess(guestToken { issuer("another-system") })
            }.code,
        )
    }

    @Test
    fun `tokens reject a future not before or issue time beyond allowed skew`() {
        for (token in listOf(
            signed { notBeforeTime(Date.from(now.plusSeconds(1))) },
            signed { issueTime(Date.from(now.plusSeconds(31))) },
            signed { expirationTime(null) },
            signed { issueTime(null) },
        )) {
            assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(token) }
        }
        tokens.readAccess(signed { issueTime(Date.from(now.plusSeconds(30))) })
    }

    @Test
    fun `malformed missing session or unknown subject tokens fail authentication`() {
        for (token in listOf(
            "not-a-jwt",
            "x".repeat(8193),
            signed { claim("session_id", null) },
            signed { claim("subject_type", "unknown-subject") },
            signed { subject(null) },
        )) {
            assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(token) }
        }
    }

    @Test
    fun `guest access verifies reservation identity and full reservation lifetime without a session`() {
        val expiry = now.plusSeconds(7 * 24 * 3600)
        val token = guestToken { expirationTime(Date.from(expiry)) }
        assertEquals(GuestAccessGrant("reservation-1", expiry, "hotel-1", now), tokens.readAccess(token))
        assertEquals(
            GuestAccessGrant("reservation-1", now.plusSeconds(60), issuedAt = now),
            tokens.readAccess(guestToken { claim("accommodation_id", null) }),
        )
        assertEquals(expiry, readerAt(now.plusSeconds(3600)).readAccess(token).expiresAt)
        assertThrows(IllegalArgumentException::class.java) {
            AccessGrant("fake-session", Subject(SubjectType.GUEST, "reservation-1", "hotel-1"), expiry)
        }
    }

    @Test
    fun `guest and human signing authority cannot be exchanged by changing subject type`() {
        val invalidTokens =
            listOf(
                signed(key = accessKey) {
                    claim("subject_type", "GUEST")
                    claim("session_id", null)
                },
                signed(key = guestKey) { claim("subject_type", "STAFF") },
                signed(key = guestKey) {
                    claim("subject_type", "OWNER")
                    claim("accommodation_id", null)
                },
                guestToken {
                    claim("subject_type", "STAFF")
                    claim("session_id", "session-1")
                },
            )
        invalidTokens.forEach { token ->
            assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(token) }
        }
    }

    @Test
    fun `guest access rejects legacy envelope sessions and malformed claims`() {
        val invalidTokens =
            listOf(
                guestToken { audience("stayflow-guest-entry") },
                guestToken { issuer("another-system") },
                guestToken { claim("session_id", "fake-session") },
                guestToken { claim("accommodation_id", " ") },
                guestToken { subject(null) },
                guestToken { subject(" ") },
                guestToken { claim("subject_type", null) },
                guestToken { issueTime(null) },
                guestToken { expirationTime(null) },
                guestToken { notBeforeTime(Date.from(now.plusSeconds(1))) },
                guestToken { issueTime(Date.from(now.plusSeconds(31))) },
                signed(key = ByteArray(64) { 0x47 }, algorithm = JWSAlgorithm.HS512) {
                    claim("subject_type", "GUEST")
                    claim("session_id", null)
                },
            )
        invalidTokens.forEach { token ->
            assertThrows(IdentityAuthenticationException::class.java) { tokens.readAccess(token) }
        }
    }

    @Test
    fun `guest and human access keys must be independent and sufficiently strong`() {
        assertThrows(IllegalArgumentException::class.java) { SignedIdentityTokens(accessKey, accessKey, Clock.systemUTC()) }
        assertThrows(IllegalArgumentException::class.java) { SignedIdentityTokens(ByteArray(31), guestKey, Clock.systemUTC()) }
        assertThrows(IllegalArgumentException::class.java) { SignedIdentityTokens(accessKey, ByteArray(31), Clock.systemUTC()) }
    }

    @Test
    fun `password storage uses salted hashes and rejects wrong missing and malformed hashes`() {
        val secrets = SecureCredentialSecrets(accessKey)
        val password = "correct test passphrase"
        val firstHash = secrets.passwordHash(password)
        val secondHash = secrets.passwordHash(password)
        assertNotEquals(password, firstHash)
        assertNotEquals(firstHash, secondHash)
        assertTrue(secrets.passwordMatches(password, firstHash))
        assertTrue(secrets.passwordMatches(password, secondHash))
        assertFalse(secrets.passwordMatches("wrong test passphrase", firstHash))
        assertFalse(secrets.passwordMatches("invalid-account-constant-work", null))
        assertFalse(secrets.passwordMatches(password, "malformed-hash"))
    }

    @Test
    fun `OTP and refresh digests cannot match different values or another pepper`() {
        val secrets = SecureCredentialSecrets(accessKey)
        val otherPepper = SecureCredentialSecrets(guestKey)
        for (value in listOf("004200", "opaque-refresh-token")) {
            val digest = secrets.digest(value)
            assertNotEquals(value, digest)
            assertTrue(secrets.matchesDigest(value, digest))
            assertFalse(secrets.matchesDigest(value + "x", digest))
            assertFalse(secrets.matchesDigest(value, ""))
            assertFalse(otherPepper.matchesDigest(value, digest))
        }
    }

    @Test
    fun `generated OTPs contain exactly six ASCII digits`() {
        val secrets = SecureCredentialSecrets(accessKey)
        repeat(1_000) {
            assertTrue(secrets.randomCode().matches(Regex("[0-9]{6}")))
        }
    }

    private fun readerAt(instant: Instant) = SignedIdentityTokens(accessKey, guestKey, Clock.fixed(instant, ZoneOffset.UTC))

    private fun accessToken() =
        tokens.issueAccess(
            AccessGrant("session-1", Subject(SubjectType.STAFF, "subject-1", "hotel-1"), now.plusSeconds(60)),
        )

    private fun guestToken(customize: JWTClaimsSet.Builder.() -> Unit = {}) =
        signed(key = guestKey) {
            subject("reservation-1")
            claim("session_id", null)
            claim("subject_type", "GUEST")
            apply(customize)
        }

    private fun signed(
        key: ByteArray = accessKey,
        algorithm: JWSAlgorithm = JWSAlgorithm.HS256,
        customize: JWTClaimsSet.Builder.() -> Unit = {},
    ): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer("stayflow")
                .audience("stayflow-api")
                .subject("subject-1")
                .claim("subject_type", SubjectType.STAFF.name)
                .claim("accommodation_id", "hotel-1")
                .claim("session_id", "session-1")
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(60)))
                .apply(customize)
                .build()
        return SignedJWT(JWSHeader(algorithm), claims).also { it.sign(MACSigner(key)) }.serialize()
    }
}
