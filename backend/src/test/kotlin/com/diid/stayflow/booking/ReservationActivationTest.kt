package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.ReservationActivationFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.service.ActivateDueReservationsService
import com.diid.stayflow.booking.application.service.LockedReservationReader
import com.diid.stayflow.booking.application.service.ReservationOccupancy
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReservationActivationTest {
    private val now = Instant.parse("2026-09-12T10:00:00Z")
    private val repository = Repository()
    private val failures = mutableListOf<String>()
    private val occupiedRooms = mutableListOf<String>()
    private var beforeLock: (() -> Unit)? = null
    private val rooms =
        object : ReservationRoomOccupancy {
            override fun accommodationId(roomId: String) = "hotel"

            override fun occupy(
                accommodationId: String,
                roomId: String,
            ): Boolean {
                if (roomId == "broken") error("Storage failure")
                if (roomId == "waiting") return false
                occupiedRooms += roomId
                return true
            }
        }
    private val scopes =
        ReservationScopeReader(
            object : ReservationProperty {
                override fun accommodation(
                    id: String,
                    lock: Boolean,
                ) = ReservationAccommodation(id, true)

                override fun room(
                    accommodationId: String,
                    roomId: String,
                    lock: Boolean,
                ): ReservationRoom {
                    if (lock) beforeLock?.invoke()
                    return ReservationRoom(roomId, accommodationId, true)
                }
            },
            ReservationPolicy(),
        )
    private val work =
        object : ReservationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    private fun service() =
        ActivateDueReservationsService(
            repository,
            rooms,
            LockedReservationReader(repository, scopes),
            ReservationOccupancy(rooms, repository, InMemoryPmsStays()),
            work,
            Clock.fixed(now, ZoneOffset.UTC),
            object : ReservationActivationFailures {
                override fun report(
                    reservationId: String,
                    failure: Exception,
                ) {
                    failures += reservationId
                }
            },
            audit =
                com.diid.stayflow.booking.application.port.outbound
                    .BookingAudit { },
        )

    private fun stay(
        id: String,
        room: String = id,
        start: Instant = now,
    ) = Reservation.register(
        id,
        room,
        now.plusSeconds(3600),
        now,
        start,
        code = "TEST0001",
        accommodationId = "hotel",
        kind = StayKind.GUEST_QR,
    )

    @Test fun `activation rechecks under lock and never activates a closed stay`() {
        repository.save(stay("closed"))
        beforeLock = { repository.values["closed"] = repository.values.getValue("closed").close(now) }
        assertEquals(0, service().execute())
        assertTrue(occupiedRooms.isEmpty())
    }

    @Test fun `one failure does not stop the batch and successful activation is idempotent`() {
        repository.save(stay("a", "broken"))
        repository.save(stay("b", "waiting"))
        repository.save(stay("c"))
        repository.save(stay("future", start = now.plusSeconds(60)))
        val service = service()
        assertEquals(1, service.execute())
        assertEquals(listOf("a"), failures)
        assertEquals(listOf("c"), occupiedRooms)
        assertEquals(now, repository.values.getValue("c").occupancyAppliedAt)
        assertEquals(0, service.execute())
        assertEquals(listOf("c"), occupiedRooms)
    }

    @Test fun `bounded cursor advances past waiting rooms and wraps for retry`() {
        repeat(100) { repository.save(stay("a%03d".format(it), "waiting")) }
        repository.save(stay("z"))
        val service = service()
        assertEquals(0, service.execute())
        assertEquals(1, service.execute())
        assertEquals(0, service.execute())
        assertEquals(listOf(100, 1, 0, 100), repository.pageSizes)
    }

    private class Repository : ReservationRepository {
        override fun checkoutCandidates(
            now: Instant,
            after: ReservationCheckoutCandidate?,
            limit: Int,
        ): List<ReservationCheckoutCandidate> = error("Not used")

        override fun pendingCheckoutsForRoom(
            roomId: String,
            now: Instant,
        ) = values.values.filter {
            it.roomId == roomId &&
                it.checkoutFinalizedAt == null &&
                it.startsAt?.let { start -> start <= now && start < it.expiresAt } == true
        }

        override fun hasLaterOccupancy(reservation: Reservation) = false

        override fun findByCode(
            accommodationId: String,
            code: String,
        ): Reservation? = null

        val values = linkedMapOf<String, Reservation>()
        val pageSizes = mutableListOf<Int>()

        override fun find(
            id: String,
            lock: Boolean,
        ) = values[id]

        override fun save(reservation: Reservation) = reservation.also { values[it.id] = it }

        override fun findLatestForRooms(
            roomIds: List<String>,
            now: Instant,
        ) = error("Not used")

        override fun hasOverlap(
            roomId: String,
            startsAt: Instant?,
            expiresAt: Instant,
            excludingId: String?,
        ) = error("Not used")

        override fun hasActiveForRoom(
            roomId: String,
            now: Instant,
        ) = error("Not used")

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
        ): List<ReservationActivationCandidate> =
            values.values
                .filter { it.needsOccupancy(now) }
                .map { ReservationActivationCandidate(it.id, it.roomId, requireNotNull(it.startsAt)) }
                .sortedWith(compareBy({ it.startsAt }, { it.id }))
                .filter { after == null || it.startsAt > after.startsAt || (it.startsAt == after.startsAt && it.id > after.id) }
                .take(limit)
                .also { pageSizes += it.size }
    }
}
