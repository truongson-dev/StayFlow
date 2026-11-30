package com.diid.stayflow.authentication.application

import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.outbound.GuestDeviceSessionRevocations
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.query.ReadActiveGuestDeviceSessionQuery
import com.diid.stayflow.authentication.application.service.AuthenticationTransaction
import com.diid.stayflow.authentication.application.service.GuestDeviceSessions
import com.diid.stayflow.authentication.application.service.ReadActiveGuestDeviceSessionService
import com.diid.stayflow.authentication.application.service.RevokeGuestDeviceSessionService
import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.GuestDeviceSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

@Tag("small")
class GuestDeviceSessionPushLifecycleTest {
    private val now = Instant.parse("2026-10-14T10:00:00Z")
    private val token = "a".repeat(32)
    private val origin = "https://guest.example.test"
    private var session =
        GuestDeviceSession(
            "device",
            "guest-device:$token",
            "stay",
            "hotel",
            origin,
            now.minusSeconds(60),
            now.plusSeconds(3600),
            now.plusSeconds(7200),
            now.minusSeconds(60),
        )
    private var guest: GuestAccess? =
        GuestAccess(
            Subject(SubjectType.GUEST, "stay", "hotel"),
            now.plusSeconds(3600),
            true,
            true,
            "Hotel",
            "101",
            admittedAt = now.minusSeconds(120),
        )
    private var insideTransaction = false
    private var failRevoke = false
    private var failRead = false
    private val revoked = mutableListOf<String>()
    private val repository =
        object : GuestDeviceSessionRepository {
            override fun findByHash(
                hash: String,
                lock: Boolean,
            ) = session.takeIf { it.tokenHash == hash }

            override fun findById(id: String) = session.takeIf { it.id == id }

            override fun insert(session: GuestDeviceSession) {
                this@GuestDeviceSessionPushLifecycleTest.session = session
            }

            override fun revoke(
                id: String,
                now: Instant,
            ) {
                session = session.copy(revokedAt = now)
            }
        }
    private val transaction =
        AuthenticationTransaction(
            object : IdentityUnitOfWork {
                override fun <T> execute(block: () -> T): T {
                    val original = session
                    insideTransaction = true
                    return try {
                        block()
                    } catch (failure: RuntimeException) {
                        session = original
                        throw failure
                    } finally {
                        insideTransaction =
                            false
                    }
                }
            },
        )
    private val sessions =
        GuestDeviceSessions(
            repository,
            object : GuestAccessRepository {
                override fun find(
                    reservationId: String,
                    expectedAccommodationId: String?,
                    lock: Boolean,
                ): GuestAccess? {
                    if (failRead) error("database unavailable")
                    return guest
                }
            },
            object : SecretDigester {
                override fun digest(value: String) = value

                override fun matchesDigest(
                    value: String,
                    digest: String,
                ) = value == digest
            },
            Clock.fixed(now, ZoneOffset.UTC),
            GuestDeviceSessionRevocations {
                assertTrue(insideTransaction)
                assertEquals(now, session.revokedAt)
                if (failRevoke) error("notification storage unavailable")
                revoked += it
            },
        )
    private val query = ReadActiveGuestDeviceSessionQuery("device", "hotel", "stay")
    private val reader = ReadActiveGuestDeviceSessionService(transaction, sessions)

    @Test fun `cookie identity carries only its own stored device session`() {
        assertEquals("device", sessions.authenticate(GuestDeviceSessionCommand(token, origin)).sessionId)
    }

    @Test fun `active lookup rejects other tenant stay and missing device`() {
        assertTrue(reader.execute(query))
        assertFalse(reader.execute(query.copy(accommodationId = "other-hotel")))
        assertFalse(reader.execute(query.copy(reservationId = "other-stay")))
        assertFalse(reader.execute(query.copy(sessionId = "other-device")))
    }

    @Test fun `active lookup rejects revoked expired and future sessions`() {
        val original = session
        session = original.copy(revokedAt = now)
        assertFalse(reader.execute(query))
        session = original.copy(expiresAt = now)
        assertFalse(reader.execute(query))
        session = original.copy(createdAt = now.plusSeconds(1))
        assertFalse(reader.execute(query))
    }

    @Test fun `current stay read rejects ended stay reversed admission and unavailable property`() {
        val original = requireNotNull(guest)
        guest = null
        assertFalse(reader.execute(query))
        guest = original.copy(expiresAt = now)
        assertFalse(reader.execute(query))
        guest = original.copy(admittedAt = now)
        assertFalse(reader.execute(query))
        guest = original.copy(accommodationAvailable = false)
        assertFalse(reader.execute(query))
        guest = original.copy(roomActive = false)
        assertFalse(reader.execute(query))
    }

    @Test fun `overstay preserves admission rules and infrastructure errors propagate`() {
        session = session.copy(tokenExpiresAt = now.minusSeconds(1))
        assertFalse(reader.execute(query))
        guest = requireNotNull(guest).copy(overstay = true)
        assertTrue(reader.execute(query))
        failRead = true
        assertThrows(IllegalStateException::class.java) { reader.execute(query) }
    }

    @Test fun `logout synchronously revokes dependencies once inside its transaction`() {
        val revoke = RevokeGuestDeviceSessionService(transaction, sessions)
        revoke.execute(GuestDeviceSessionCommand(token, "https://wrong.example.test"))
        assertTrue(revoked.isEmpty())
        revoke.execute(GuestDeviceSessionCommand(token, origin))
        revoke.execute(GuestDeviceSessionCommand(token, origin))
        assertEquals(listOf("device"), revoked)
    }

    @Test fun `dependent revocation failure rolls back device revocation`() {
        failRevoke = true
        assertThrows(IllegalStateException::class.java) {
            RevokeGuestDeviceSessionService(transaction, sessions).execute(GuestDeviceSessionCommand(token, origin))
        }
        assertEquals(null, session.revokedAt)
        assertTrue(revoked.isEmpty())
    }
}
