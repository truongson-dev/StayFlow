package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.GuestQrWithdrawals
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.StayEnd
import com.diid.stayflow.booking.application.service.FinalizeDueReservationsService
import com.diid.stayflow.booking.application.service.LockedReservationReader
import com.diid.stayflow.booking.application.service.ReservationCheckout
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.ReservationPmsStay
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReservationCheckoutTest {
    private val now = Instant.parse("2026-09-12T12:00:00Z")
    private val checkoutIntents = InMemoryCheckoutIntents()
    private val repository = Repository()
    private val dirty = mutableListOf<String>()
    private val tasks = mutableListOf<String>()
    private val closedStays = mutableListOf<String>()
    private val withdrawnQr = mutableSetOf<String>()
    private val failures = mutableListOf<String>()
    private val pmsStays = InMemoryPmsStays()
    private var checkedOut = 0
    private val checkout =
        ReservationCheckout(
            repository,
            ReservationRoomCheckout { _, room ->
                if (room == "broken") error("Room unavailable")
                dirty += room
            },
            ReservationCheckoutTasks { _, room ->
                tasks += room
                "task-${tasks.size}"
            },
            pmsStays,
            org.mockito.Mockito.mock(com.diid.stayflow.booking.application.port.outbound.BookingStayGuests::class.java),
            org.mockito.Mockito.mock(com.diid.stayflow.booking.domain.port.outbound.BookingRepository::class.java),
            object : ReservationStayTasks {
                override fun move(
                    accommodationId: String,
                    reservationId: String,
                    fromRoomId: String,
                    toRoomId: String,
                ) = error("Must not move")

                override fun close(
                    accommodationId: String,
                    reservationId: String,
                    end: StayEnd,
                ): Int {
                    assertEquals(StayEnd.CHECKED_OUT, end)
                    closedStays += reservationId
                    return 1
                }
            },
            GuestQrWithdrawals { _, reservationId -> withdrawnQr += reservationId },
            org.mockito.Mockito.mock(com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture::class.java),
            audit =
                com.diid.stayflow.booking.application.port.outbound
                    .BookingAudit { },
            intents = checkoutIntents,
            metrics =
                object : BookingStayCounter {
                    override fun checkedIn() = error("A checkout is not a check-in")

                    override fun checkedOut() {
                        checkedOut++
                    }
                },
        )
    private var beforeLock: (() -> Unit)? = null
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

    private fun scheduler() =
        FinalizeDueReservationsService(
            repository,
            LockedReservationReader(repository, scopes),
            checkout,
            work,
            Clock.fixed(now, ZoneOffset.UTC),
            ReservationCheckoutFailures { id, _ ->
                failures +=
                    id
            },
            audit =
                com.diid.stayflow.booking.application.port.outbound
                    .BookingAudit { },
        )

    private fun stay(
        id: String = "stay",
        room: String = id,
        end: Instant = now,
        start: Instant = now.minusSeconds(3600),
        occupied: Boolean = true,
        kind: StayKind = StayKind.GUEST_QR,
    ) = Reservation.rehydrate(id, room, end, start, if (occupied) start else null, "TEST0001", "hotel", kind)

    @Test fun `local close then replayed PMS checkout shares one cleaning task`() {
        val current = repository.save(stay(end = now.plusSeconds(3600)))
        val external =
            pmsStays.save(
                ReservationPmsStay("pms", "hotel", "account", "booking", "line", current.roomId, current.id, null, now, now),
            )
        checkout.finish(current, now)
        checkout.finishPmsStay(pmsStays.rows.getValue(external.id), now.plusSeconds(60))
        assertEquals(listOf(current.roomId), tasks)
        assertEquals(listOf(current.id), closedStays)
        assertEquals(setOf(current.id), withdrawnQr)
        assertEquals("task-1", pmsStays.rows.getValue(external.id).cleaningTaskId)
    }

    @Test fun `a stay that moves out of its room withdraws its guest QR hand-over, even when the room is not dirtied`() {
        checkout.moveOut(repository.save(stay("moved", end = now.plusSeconds(3600))), now)
        checkout.moveOut(repository.save(stay("future", end = now.plusSeconds(3600), occupied = false)), now)
        assertEquals(setOf("moved", "future"), withdrawnQr)
        assertEquals(listOf("moved"), dirty)
        assertEquals(emptyList<String>(), closedStays)
        // Vacating alone (a used room given back by Reverse Check In) leaves the hand-over to the stay's closer.
        checkout.vacate(repository.save(stay("reversed", end = now.plusSeconds(3600))), now)
        assertEquals(setOf("moved", "future"), withdrawnQr)
    }

    @Test fun `distinct PMS stay and transferred room each receive their own cleaning task`() {
        val first =
            pmsStays.save(
                ReservationPmsStay("first", "hotel", "account", "booking", "line", "room", null, null, now, now),
            )
        checkout.finishPmsStay(first, now)
        checkout.finishPmsStay(pmsStays.rows.getValue(first.id), now.plusSeconds(1))
        val transferred = pmsStays.save(first.copy(id = "transferred", roomId = "other"))
        checkout.finishPmsStay(transferred, now.plusSeconds(2))
        val next = pmsStays.save(first.copy(id = "next", pmsRoomStayId = "next-line"))
        checkout.finishPmsStay(next, now.plusSeconds(3))
        assertEquals(listOf("room", "other", "room"), tasks)
    }

    @Test fun `manual close dirties and creates once while retries preserve the original checkout`() {
        val initial = repository.save(stay(end = now.plusSeconds(3600)))
        val closed = checkout.finish(initial, now)
        assertEquals(now, closed.expiresAt)
        assertEquals(now, closed.checkoutFinalizedAt)
        assertEquals(closed, checkout.finish(closed, now.plusSeconds(10)))
        assertEquals(listOf("stay"), dirty)
        assertEquals(listOf("stay"), tasks)
        // The stay's open requests and room inspection end with it, once.
        assertEquals(listOf("stay"), closedStays)
    }

    @Test fun `a checked-in stay is counted as one checkout and a retry does not count it again`() {
        val initial = repository.save(stay(end = now.plusSeconds(3600), kind = StayKind.BOOKING))
        val closed = checkout.finish(initial, now)
        assertEquals(1, checkedOut)
        checkout.finish(closed, now.plusSeconds(10))
        assertEquals(1, checkedOut)
    }

    @Test fun `every kind that checks in is counted and a Guest QR stay is not`() {
        for (kind in listOf(StayKind.BOOKING, StayKind.WALK_IN, StayKind.EXTERNAL)) {
            checkout.finish(repository.save(stay("stay-$kind", kind = kind)), now)
        }
        assertEquals(3, checkedOut)
        checkout.finish(repository.save(stay("qr", kind = StayKind.GUEST_QR)), now)
        assertEquals(3, checkedOut)
    }

    @Test fun `a PMS checkout is counted like a desk checkout`() {
        val booked = repository.save(stay("pms", "room-pms", end = now.plusSeconds(3600), kind = StayKind.EXTERNAL))
        val line =
            pmsStays.save(
                ReservationPmsStay("line", "hotel", "account", "booking", "pms-1", booked.roomId, booked.id, null, now, now),
            )
        checkout.finishPmsStay(line, now)
        assertEquals(1, checkedOut)
    }

    @Test fun `cancelled future and never occupied expired stays create no cleanup`() {
        checkout.finish(repository.save(stay(start = now.plusSeconds(60), end = now.plusSeconds(3600), occupied = false)), now)
        checkout.finish(repository.save(stay("missed", occupied = false)), now)
        assertTrue(dirty.isEmpty())
        assertTrue(tasks.isEmpty())
        assertTrue(repository.values.values.all { it.checkoutFinalizedAt == now })
    }

    @Test fun `older delayed checkout cannot dirty a newer occupant`() {
        val old = repository.save(stay("old", "room", end = now.minusSeconds(60), start = now.minusSeconds(7200)))
        repository.save(stay("new", "room", end = now.plusSeconds(3600)))
        checkout.finish(old, now)
        assertTrue(dirty.isEmpty())
        assertTrue(tasks.isEmpty())
        assertNotNull(repository.values.getValue("old").checkoutFinalizedAt)
    }

    @Test fun `PMS closes arrived stays including external occupancy but keeps future booking`() {
        repository.save(stay("arrived", "room", end = now.plusSeconds(3600), occupied = false))
        repository.save(stay("future", "room", end = now.plusSeconds(7200), start = now.plusSeconds(3600), occupied = false))
        checkout.finishPms("hotel", "room", now)
        assertEquals(now, repository.values.getValue("arrived").expiresAt)
        assertNull(repository.values.getValue("future").checkoutFinalizedAt)
        assertEquals(listOf("arrived"), closedStays)
        assertTrue(dirty.isEmpty())
        assertEquals(listOf("room"), tasks)
    }

    @Test fun `PMS without reservation still creates cleanup and does not write room status`() {
        checkout.finishPms("hotel", "external", now)
        assertTrue(repository.values.isEmpty())
        assertTrue(dirty.isEmpty())
        assertEquals(listOf("external"), tasks)
    }

    @Test fun `scheduler handles exact deadline and continues after a failed room`() {
        repository.save(stay("a", "broken"))
        repository.save(stay("b"))
        repository.save(stay("future", end = now.plusSeconds(1)))
        val job = scheduler()
        assertEquals(1, job.execute())
        assertEquals(listOf("a"), failures)
        assertEquals(listOf("b"), tasks)
        assertEquals(0, job.execute())
        assertEquals(listOf("b"), tasks)
    }

    @Test fun `scheduler ends only a Guest QR stay at its expiry and leaves every checked-in kind to its checkout`() {
        repository.save(stay("booked", kind = StayKind.BOOKING))
        repository.save(stay("walk-in", kind = StayKind.WALK_IN))
        repository.save(stay("external", kind = StayKind.EXTERNAL))
        repository.save(stay("qr"))
        assertEquals(1, scheduler().execute())
        assertEquals(listOf("qr"), tasks)
        assertEquals(listOf("qr"), dirty)
        for (id in listOf("booked", "walk-in", "external")) assertNull(repository.values.getValue(id).checkoutFinalizedAt)
        assertNotNull(repository.values.getValue("qr").checkoutFinalizedAt)
        assertEquals(listOf("qr"), closedStays)
    }

    @Test fun `scheduler rechecks extended deadline under lock`() {
        repository.save(stay())
        beforeLock = { repository.save(stay(end = now.plusSeconds(3600))) }
        assertEquals(0, scheduler().execute())
        assertTrue(tasks.isEmpty())
    }

    @Test fun `scheduler rotates past a full failed batch without starving later stays`() {
        repeat(100) { repository.save(stay("a%03d".format(it), "broken")) }
        repository.save(stay("z"))
        val job = scheduler()
        assertEquals(0, job.execute())
        assertEquals(1, job.execute())
        assertEquals(0, job.execute())
        assertEquals(listOf("z"), tasks)
        assertEquals(200, failures.size)
    }

    private class Repository : ReservationRepository {
        val values = linkedMapOf<String, Reservation>()

        override fun find(
            id: String,
            lock: Boolean,
        ) = values[id]

        override fun save(reservation: Reservation) = reservation.also { values[it.id] = it }

        override fun findByCode(
            accommodationId: String,
            code: String,
        ): Reservation? = error("Not used")

        override fun findLatestForRooms(
            roomIds: List<String>,
            now: Instant,
        ): List<Reservation> = error("Not used")

        override fun hasOverlap(
            roomId: String,
            startsAt: Instant?,
            expiresAt: Instant,
            excludingId: String?,
        ): Boolean = error("Not used")

        override fun hasActiveForRoom(
            roomId: String,
            now: Instant,
        ): Boolean = error("Not used")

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
        ): List<ReservationActivationCandidate> = error("Not used")

        override fun pendingCheckoutsForRoom(
            roomId: String,
            now: Instant,
        ) = values.values.filter {
            it.roomId == roomId &&
                it.checkoutFinalizedAt == null &&
                it.startsAt?.let { start -> start <= now && start < it.expiresAt } == true
        }

        override fun hasLaterOccupancy(reservation: Reservation) =
            values.values.any {
                it.roomId == reservation.roomId &&
                    it.id != reservation.id &&
                    it.occupancyAppliedAt != null &&
                    it.startsAt!! > reservation.startsAt!!
            }

        override fun checkoutCandidates(
            now: Instant,
            after: ReservationCheckoutCandidate?,
            limit: Int,
        ) = values.values
            .filter { it.checkoutFinalizedAt == null && it.expiresAt <= now && it.kind.endsAtExpiry }
            .map { ReservationCheckoutCandidate(it.id, it.accommodationId, it.expiresAt) }
            .sortedWith(compareBy({ it.expiresAt }, { it.id }))
            .filter { after == null || it.expiresAt > after.expiresAt || (it.expiresAt == after.expiresAt && it.id > after.id) }
            .take(limit)
    }
}
