package com.diid.stayflow.booking

import com.diid.stayflow.authentication.domain.model.GuestAccessGrant
import com.diid.stayflow.booking.adapter.outbound.configuration.ConfiguredGuestEntryLinks
import com.diid.stayflow.booking.adapter.outbound.security.SignedGuestAccessTokens
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.StayKind
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.crypto.MACVerifier
import com.nimbusds.jwt.SignedJWT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

class ReservationCredentialTest {
    @Test fun `checkin between whole seconds grants access immediately without moving arrival into the future`() {
        val now = Instant.parse("2026-09-28T17:00:00.500Z")
        val stay =
            Reservation.register(
                "reservation",
                "room",
                now.plusSeconds(300),
                now,
                now,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertEquals(now, stay.startsAt)
        assertTrue(stay.needsOccupancy(now))
        val key = ByteArray(32) { 41 }
        val token = SignedGuestAccessTokens(key).issue(stay.id, stay.accommodationId, now, stay.expiresAt, requireNotNull(stay.startsAt))
        val verifier =
            com.diid.stayflow.authentication.adapter.outbound.security.SignedIdentityTokens(
                ByteArray(32) { 42 },
                key,
                java.time.Clock.fixed(now, java.time.ZoneOffset.UTC),
            )
        assertEquals(stay.id, (verifier.readAccess(token) as GuestAccessGrant).reservationId)
    }

    @Test fun `immediate arrival keeps its precision after a checkout in the same second`() {
        val checkout = Instant.parse("2026-09-28T17:00:00.500Z")
        val now = checkout.plusMillis(100)
        val stay =
            Reservation.register(
                "next",
                "room",
                now.plusSeconds(300),
                now,
                code = "TEST0002",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertTrue(requireNotNull(stay.startsAt).isAfter(checkout))
        assertTrue(stay.needsOccupancy(now))
    }

    @Test fun `future QR is rejected before arrival accepted at arrival and carries its checkout`() {
        val start = Instant.parse("2026-09-12T14:00:00Z")
        val end = start.plusSeconds(86400)
        val key = ByteArray(32) { 41 }
        val token = SignedGuestAccessTokens(key).issue("reservation", "hotel", start.minusSeconds(3600), end, start)
        assertEquals(
            start,
            SignedJWT
                .parse(token)
                .jwtClaimsSet.notBeforeTime
                .toInstant(),
        )

        fun verifier(at: Instant) =
            com.diid.stayflow.authentication.adapter.outbound.security.SignedIdentityTokens(
                ByteArray(32) {
                    42
                },
                key,
                java.time.Clock.fixed(at, java.time.ZoneOffset.UTC),
            )
        assertThrows<com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException> {
            verifier(start.minusNanos(1)).readAccess(token)
        }
        assertEquals("reservation", (verifier(start).readAccess(token) as GuestAccessGrant).reservationId)
        // At checkout the token is still read: authentication asks the stay whether its guest is still in house (REQ-05).
        assertEquals(end, verifier(end).readAccess(token).expiresAt)
    }

    @Test fun `guest token is signed and carries only the reservation business subject`() {
        val key = ByteArray(32) { 41 }
        val now = Instant.parse("2026-09-06T10:00:00Z")
        val token = SignedGuestAccessTokens(key).issue("reservation", "hotel", now, now.plusSeconds(300))
        val jwt = SignedJWT.parse(token)
        assertEquals(JWSAlgorithm.HS256, jwt.header.algorithm)
        assertTrue(jwt.verify(MACVerifier(key)))
        assertFalse(jwt.verify(MACVerifier(ByteArray(32) { 42 })))
        val claims = jwt.jwtClaimsSet
        assertEquals("stayflow", claims.issuer)
        assertEquals(listOf("stayflow-api"), claims.audience)
        assertEquals("reservation", claims.subject)
        assertEquals("GUEST", claims.getStringClaim("subject_type"))
        assertNull(claims.getClaim("accommodation_id"))
        assertEquals(now.plusSeconds(300), claims.expirationTime.toInstant())
        assertEquals(now, claims.issueTime.toInstant())
        assertNull(claims.getClaim("session_id"))
        val url = ConfiguredGuestEntryLinks("https://guest.example/?locale=vi").access(token)
        assertEquals("https://guest.example/?locale=vi#access_token=$token", url)
    }

    @Test fun `declaration link contains only the public accommodation data`() {
        assertEquals(
            "https://room.example/guest/checkin?accommodation=hotel-a",
            ConfiguredGuestEntryLinks("https://room.example/guest/").declaration("hotel-a"),
        )
        assertEquals(
            "https://guest.example/app/checkin?locale=vi&accommodation=a%26b",
            ConfiguredGuestEntryLinks("https://guest.example/app?locale=vi").declaration("a&b"),
        )
    }

    @Test fun `invalid key and ambiguous guest URL fail startup`() {
        assertThrows<IllegalArgumentException> { SignedGuestAccessTokens(ByteArray(16)) }
        listOf("/guest", "javascript:alert(1)", "https://user:pass@guest.example", "https://guest.example/#existing").forEach {
            assertThrows<IllegalArgumentException> { ConfiguredGuestEntryLinks(it) }
        }
    }
}
