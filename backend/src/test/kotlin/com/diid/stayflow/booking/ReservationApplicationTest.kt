package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.command.CloseReservationCommand
import com.diid.stayflow.booking.application.command.RegisterReservationCommand
import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestCredentialUnavailable
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationCodeGenerator
import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.StayEnd
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.booking.application.service.CloseReservationService
import com.diid.stayflow.booking.application.service.GuestCredentialIssuer
import com.diid.stayflow.booking.application.service.LockedReservationReader
import com.diid.stayflow.booking.application.service.RegisterReservationService
import com.diid.stayflow.booking.application.service.ReservationBoundary
import com.diid.stayflow.booking.application.service.ReservationCheckout
import com.diid.stayflow.booking.application.service.ReservationOccupancy
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.application.service.ReservationStays
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReservationApplicationTest {
    private val now = Instant.parse("2026-09-06T10:00:00Z")
    private val checkoutIntents = InMemoryCheckoutIntents()
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val actor = ReservationActor(ReservationActorKind.OWNER, "owner", null)
    private val activity =
        object : ReservationStaffActivity {
            override fun append(
                actor: ReservationActor,
                accommodationId: String,
                action: String,
                targetType: String,
                targetId: String,
                occurredAt: Instant,
                details: Map<String, String>,
            ) {}
        }
    private val boundary = ReservationBoundary()

    @Test fun `register locks scope before saving and credential failure rolls back through public boundary`() {
        val events = mutableListOf<String>()
        val repository = MemoryRepository(events)
        val work =
            object : ReservationUnitOfWork {
                override fun <T> execute(block: () -> T): T {
                    val original = repository.current
                    return try {
                        block()
                    } catch (failure: RuntimeException) {
                        repository.current = original
                        events += "rollback"
                        throw failure
                    }
                }
            }
        val scopes = scopes(events, available = true)
        val tokens =
            object : GuestAccessTokens {
                override fun issue(
                    reservationId: String,
                    accommodationId: String,
                    issuedAt: Instant,
                    expiresAt: Instant,
                    startsAt: Instant,
                ): String {
                    assertNotNull(repository.current)
                    events += "sign"
                    return "jwt"
                }
            }
        val qr =
            object : GuestEntryLinks {
                override fun access(accessToken: String): String = throw GuestCredentialUnavailable()

                override fun declaration(accommodationId: String): String = throw GuestCredentialUnavailable()
            }
        val service =
            RegisterReservationService(
                stays(repository, scopes, GuestCredentialIssuer(tokens, qr, NoBookings)),
                work,
                boundary,
                clock,
                authorization(events),
                activity,
            )
        val failure =
            assertThrows<ReservationOperationException> {
                service.execute(
                    RegisterReservationCommand(actor, "hotel", "room", now.plusSeconds(300)),
                )
            }
        assertEquals(ReservationOperationFailureKind.UNAVAILABLE, failure.kind)
        assertNull(repository.current)
        assertEquals(
            listOf(
                "authorize:UPDATE_EXPIRY:true",
                "authorize:GENERATE_QR:true",
                "accommodation:true",
                "room:true",
                "save",
                "save",
                "sign",
                "rollback",
            ),
            events,
        )
    }

    @Test fun `close uses freshly locked expiry and preserves already expired row despite inactive scope`() {
        val events = mutableListOf<String>()
        val repository = MemoryRepository(events)
        repository.current =
            Reservation.rehydrate(
                "reservation",
                "room",
                now.plusSeconds(300),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        repository.locked =
            Reservation.rehydrate(
                "reservation",
                "room",
                now.minusSeconds(60),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        val service =
            CloseReservationService(
                stays(repository, scopes(events, false), credentials()),
                directWork(),
                boundary,
                clock,
                authorization(events),
                activity,
            )
        val result = service.execute(CloseReservationCommand(actor, "hotel", "reservation"))
        assertEquals(now.minusSeconds(60), result.expiresAt)
        assertNotNull(repository.current)
        assertEquals(
            listOf("authorize:UPDATE_EXPIRY:true", "reservation:false", "accommodation:true", "room:true", "reservation:true", "save"),
            events,
        )
    }

    @Test fun `a native StayFlow accommodation refuses a manual stay before saving anything`() {
        val events = mutableListOf<String>()
        val repository = MemoryRepository(events)
        val register =
            RegisterReservationService(
                stays(repository, scopes(events, available = true, nativePms = true), credentials()),
                directWork(),
                boundary,
                clock,
                authorization(events),
                activity,
            )
        val failure =
            assertThrows<ReservationOperationException> {
                register.execute(RegisterReservationCommand(actor, "hotel", "room", now.plusSeconds(300)))
            }
        assertEquals("RESERVATION_NATIVE_PMS_BOOKING_REQUIRED", failure.code)
        assertEquals(ReservationOperationFailureKind.CONFLICT, failure.kind)
        assertNull(repository.current)
        // Capabilities are checked first, so a caller without them still gets 403.
        assertEquals(listOf("authorize:UPDATE_EXPIRY:true", "authorize:GENERATE_QR:true", "accommodation:true", "room:true"), events)
    }

    @Test fun `denied create and close cannot read scope save or issue credentials`() {
        val events = mutableListOf<String>()
        val repository = MemoryRepository(events)
        val denied =
            object : ReservationAuthorization {
                override fun requireCapability(
                    actor: ReservationActor,
                    accommodationId: String,
                    capability: ReservationCapability,
                    lock: Boolean,
                ): Unit =
                    throw com.diid.stayflow.booking.domain.exception.ReservationFailure(
                        "RESERVATION_FORBIDDEN",
                        com.diid.stayflow.booking.domain.exception.ReservationFailureKind.FORBIDDEN,
                        "Denied",
                    )
            }
        val credentials =
            GuestCredentialIssuer(
                object : GuestAccessTokens {
                    override fun issue(
                        reservationId: String,
                        accommodationId: String,
                        issuedAt: Instant,
                        expiresAt: Instant,
                        startsAt: Instant,
                    ): String = error("Must not issue")
                },
                object : GuestEntryLinks {
                    override fun access(accessToken: String): String = error("Must not render")

                    override fun declaration(accommodationId: String): String = error("Must not render")
                },
                NoBookings,
            )
        val scope = scopes(events, true)
        val register =
            RegisterReservationService(stays(repository, scope, credentials), directWork(), boundary, clock, denied, activity)
        val close =
            CloseReservationService(stays(repository, scope, credentials), directWork(), boundary, clock, denied, activity)
        assertEquals(
            ReservationOperationFailureKind.FORBIDDEN,
            assertThrows<ReservationOperationException> {
                register.execute(RegisterReservationCommand(actor, "hotel", "room", now.plusSeconds(300)))
            }.kind,
        )
        assertEquals(
            ReservationOperationFailureKind.FORBIDDEN,
            assertThrows<ReservationOperationException> {
                close.execute(CloseReservationCommand(actor, "hotel", "reservation"))
            }.kind,
        )
        assertTrue(events.isEmpty())
    }

    private fun stays(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
        credentials: GuestCredentialIssuer,
    ) = ReservationStays(
        repository,
        scopes,
        LockedReservationReader(repository, scopes),
        credentials,
        ReservationPolicy(),
        occupancy(repository),
        checkout(repository),
        ReservationCodeGenerator { "TEST0001" },
        NoBookings,
        NoStayTasks,
    )

    private object NoStayTasks : ReservationStayTasks {
        override fun move(
            accommodationId: String,
            reservationId: String,
            fromRoomId: String,
            toRoomId: String,
        ) = Unit

        override fun close(
            accommodationId: String,
            reservationId: String,
            end: StayEnd,
        ) = 0
    }

    private object NoBookings : ReservationBookings {
        override fun lockRoom(
            accommodationId: String,
            roomId: String,
        ) = Unit

        override fun holdsRoom(
            accommodationId: String,
            roomId: String,
            startsAt: Instant,
            expiresAt: Instant,
            reservationId: String?,
        ) = false

        override fun ownedStays(
            accommodationId: String,
            reservationIds: Collection<String>,
        ) = emptySet<String>()

        override fun inHouse(
            accommodationId: String,
            reservationId: String,
        ) = false
    }

    private fun credentials() =
        GuestCredentialIssuer(
            object : GuestAccessTokens {
                override fun issue(
                    reservationId: String,
                    accommodationId: String,
                    issuedAt: Instant,
                    expiresAt: Instant,
                    startsAt: Instant,
                ): String = error("Must not issue")
            },
            object : GuestEntryLinks {
                override fun access(accessToken: String): String = error("Must not render")

                override fun declaration(accommodationId: String): String = error("Must not render")
            },
            NoBookings,
        )

    private fun checkout(repository: ReservationRepository) =
        ReservationCheckout(
            repository,
            ReservationRoomCheckout { _, _ -> error("Must not dirty") },
            ReservationCheckoutTasks { _, _ -> error("Must not create task") },
            InMemoryPmsStays(),
            org.mockito.Mockito.mock(com.diid.stayflow.booking.application.port.outbound.BookingStayGuests::class.java),
            org.mockito.Mockito.mock(com.diid.stayflow.booking.domain.port.outbound.BookingRepository::class.java),
            NoStayTasks,
            com.diid.stayflow.booking.application.port.outbound
                .GuestQrWithdrawals { _, _ -> },
            org.mockito.Mockito.mock(com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture::class.java),
            audit =
                com.diid.stayflow.booking.application.port.outbound
                    .BookingAudit { },
            intents = checkoutIntents,
        )

    private fun occupancy(repository: ReservationRepository) =
        ReservationOccupancy(
            object : ReservationRoomOccupancy {
                override fun accommodationId(roomId: String) = "hotel"

                override fun occupy(
                    accommodationId: String,
                    roomId: String,
                ) = true
            },
            repository,
            InMemoryPmsStays(),
        )

    private fun authorization(events: MutableList<String>) =
        object : ReservationAuthorization {
            override fun requireCapability(
                actor: ReservationActor,
                accommodationId: String,
                capability: ReservationCapability,
                lock: Boolean,
            ) {
                assertEquals(this@ReservationApplicationTest.actor, actor)
                assertEquals("hotel", accommodationId)
                events += "authorize:$capability:$lock"
            }
        }

    private fun scopes(
        events: MutableList<String>,
        available: Boolean,
        nativePms: Boolean = false,
    ) = ReservationScopeReader(
        object : ReservationProperty {
            override fun accommodation(
                id: String,
                lock: Boolean,
            ): ReservationAccommodation {
                events += "accommodation:$lock"
                return ReservationAccommodation(id, available, nativePms)
            }

            override fun room(
                accommodationId: String,
                roomId: String,
                lock: Boolean,
            ): ReservationRoom {
                events += "room:$lock"
                return ReservationRoom(roomId, accommodationId, available)
            }
        },
        ReservationPolicy(),
    )

    private fun directWork() =
        object : ReservationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    private class MemoryRepository(
        private val events: MutableList<String>,
    ) : ReservationRepository {
        override fun checkoutCandidates(
            now: Instant,
            after: ReservationCheckoutCandidate?,
            limit: Int,
        ): List<ReservationCheckoutCandidate> = error("Not used")

        override fun pendingCheckoutsForRoom(
            roomId: String,
            now: Instant,
        ) = listOfNotNull(current).filter {
            it.roomId == roomId &&
                it.checkoutFinalizedAt == null &&
                it.startsAt?.let { start -> start <= now && start < it.expiresAt } == true
        }

        override fun hasLaterOccupancy(reservation: Reservation) = false

        override fun findByCode(
            accommodationId: String,
            code: String,
        ): Reservation? = null

        var current: Reservation? = null
        var locked: Reservation? = null

        override fun find(
            id: String,
            lock: Boolean,
        ): Reservation? {
            events += "reservation:$lock"
            return if (lock) locked ?: current else current
        }

        override fun findLatestForRooms(
            roomIds: List<String>,
            now: Instant,
        ) = listOfNotNull(current).filter { it.roomId in roomIds }

        override fun hasOverlap(
            roomId: String,
            startsAt: Instant?,
            expiresAt: Instant,
            excludingId: String?,
        ) = current?.let {
            it.roomId == roomId && it.id != excludingId && (startsAt == null || it.expiresAt > startsAt) &&
                (it.startsAt?.let { start -> start < expiresAt && start < it.expiresAt } ?: true)
        } == true

        override fun overlapping(
            accommodationId: String,
            roomIds: Set<String>,
            from: Instant,
            to: Instant,
        ): List<Reservation> = error("Not used")

        override fun activationCandidates(
            now: Instant,
            after: ReservationActivationCandidate?,
            limit: Int,
        ) = listOfNotNull(current)
            .filter {
                it.needsOccupancy(now)
            }.map { ReservationActivationCandidate(it.id, it.roomId, requireNotNull(it.startsAt)) }
            .take(limit)

        override fun save(reservation: Reservation): Reservation {
            events += "save"
            current = reservation
            return reservation
        }

        override fun hasActiveForRoom(
            roomId: String,
            now: Instant,
        ) = current?.let { it.roomId == roomId && it.isActive(now) } == true
    }
}
