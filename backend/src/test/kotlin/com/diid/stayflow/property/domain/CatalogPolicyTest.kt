package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import com.diid.stayflow.property.domain.model.RoomWithdrawal
import com.diid.stayflow.property.domain.service.CatalogPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class CatalogPolicyTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val policy = CatalogPolicy()
    private val floor = Floor.create("floor", "hotel", "F", "Floor", 0, now = now)
    private val type = RoomType.create("type", "hotel", "T", "Type", 1, 0, 2, 0, now = now)
    private val status = RoomStatus.create("status", "hotel", "READY", "Status", null, 0, now = now)
    private val room = Room.create("room", "hotel", "R", null, "type", "floor", "status", now = now)

    @Test fun `room references must exist match identifiers and share scope`() {
        policy.requireRoomReferences(room, floor, type, status)
        for (candidate in listOf(
            null,
            Floor.create("other", "hotel", "F", "Floor", 0, now),
            Floor.create("floor", "other", "F", "Floor", 0, now),
        )) {
            val failure = assertThrows(PropertyFailure::class.java) { policy.requireRoomReferences(room, candidate, type, status) }
            assertEquals(PropertyFailureKind.NOT_FOUND, failure.kind)
        }
    }

    @Test fun `every room reference must be active`() {
        for ((f, t, s) in listOf(
            Triple(floor.deactivate(now), type, status),
            Triple(floor, type.deactivate(now), status),
            Triple(floor, type, status.deactivate(now)),
        )) {
            val failure = assertThrows(PropertyFailure::class.java) { policy.requireRoomReferences(room, f, t, s) }
            assertEquals(PropertyFailureKind.CONFLICT, failure.kind)
        }
    }

    @Test fun `catalog references and room reservations block deactivation`() {
        for (resource in listOf(floor, type, status)) {
            assertThrows(PropertyFailure::class.java) { policy.requireDeactivatable(resource, true, false) }
            policy.requireDeactivatable(resource, false, false)
        }
        assertThrows(PropertyFailure::class.java) { policy.requireDeactivatable(room, false, true) }
        policy.requireDeactivatable(room, false, false)
    }

    @Test fun `a ready room has nobody in house and an occupied one has a guest, while housekeeping statuses are free`() {
        val (ready, occupied, dirty, maintenance) =
            listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE").map { RoomStatus.create(it, "hotel", it, it, null, 0, now = now) }
        val refused = { status: RoomStatus, inHouse: Boolean ->
            assertThrows(PropertyFailure::class.java) { policy.requireStatusMatchesOccupancy(status, inHouse) }.code
        }
        assertEquals("PROPERTY_ROOM_IN_HOUSE", refused(ready, true))
        assertEquals("PROPERTY_ROOM_NOT_IN_HOUSE", refused(occupied, false))
        policy.requireStatusMatchesOccupancy(ready, false)
        policy.requireStatusMatchesOccupancy(occupied, true)
        for (status in listOf(dirty, maintenance)) {
            for (inHouse in listOf(true, false)) policy.requireStatusMatchesOccupancy(status, inHouse)
        }
    }

    @Test fun `a room leaves its type only when no live row holds it and the type keeps a room per row`() {
        policy.requireWithdrawable(null)
        policy.requireWithdrawable(RoomWithdrawal(type.id, held = false, overflowAt = null))
        assertEquals(
            "PROPERTY_ROOM_HAS_RESERVATION",
            assertThrows(PropertyFailure::class.java) {
                policy.requireDeactivatable(room, false, false, RoomWithdrawal(type.id, held = true, overflowAt = null))
            }.code,
        )
        val from = now.plusSeconds(86_400)
        val overbooked =
            assertThrows(PropertyFailure::class.java) {
                policy.requireWithdrawable(RoomWithdrawal(type.id, held = false, overflowAt = from))
            }
        assertEquals("PROPERTY_ROOM_TYPE_OVERBOOKED", overbooked.code)
        assertEquals(mapOf("roomTypeId" to type.id, "from" to from.toString()), overbooked.params)
    }

    @Test fun `only an inactive room with live scoped references can be reactivated`() {
        policy.requireActivatable(room.deactivate(now), floor, type, status)
        assertEquals(
            PropertyFailureKind.CONFLICT,
            assertThrows(PropertyFailure::class.java) {
                policy.requireActivatable(room, floor, type, status)
            }.kind,
        )
        assertEquals(
            PropertyFailureKind.NOT_FOUND,
            assertThrows(PropertyFailure::class.java) {
                policy.requireActivatable(room.deactivate(now), null, type, status)
            }.kind,
        )
        assertEquals(
            PropertyFailureKind.NOT_FOUND,
            assertThrows(PropertyFailure::class.java) {
                policy.requireActivatable(room.deactivate(now), Floor.create("floor", "other", "F", "Floor", 0, now), type, status)
            }.kind,
        )
        for ((f, t, s) in listOf(
            Triple(floor.deactivate(now), type, status),
            Triple(floor, type.deactivate(now), status),
            Triple(floor, type, status.deactivate(now)),
        )) {
            assertEquals(
                PropertyFailureKind.CONFLICT,
                assertThrows(PropertyFailure::class.java) {
                    policy.requireActivatable(room.deactivate(now), f, t, s)
                }.kind,
            )
        }
        for (resource in listOf(floor, type, status)) {
            policy.requireActivatable(resource.deactivate(now))
            assertEquals(
                PropertyFailureKind.CONFLICT,
                assertThrows(PropertyFailure::class.java) { policy.requireActivatable(resource) }.kind,
            )
        }
    }

    @Test fun `inactive resources cannot be updated or deactivated regardless of usage`() {
        for (resource in listOf(floor.deactivate(now), type.deactivate(now), status.deactivate(now), room.deactivate(now))) {
            assertThrows(PropertyFailure::class.java) { policy.requireUpdatable(resource) }
            assertThrows(PropertyFailure::class.java) { policy.requireDeactivatable(resource, false, false) }
        }
    }
}
