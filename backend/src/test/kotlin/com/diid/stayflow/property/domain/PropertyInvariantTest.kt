package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class PropertyInvariantTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val accommodation =
        Accommodation.create(
            "hotel",
            "owner",
            "Hotel",
            "H",
            "test",
            null,
            null,
            null,
            now = now,
            agencyId = "agency",
        )

    @Test fun `operational generations survive catalog edits and advance across consecutive stays`() {
        val ready = RoomStatus.create("ready", "hotel", "READY", "Ready", null, 0, now)
        val occupied = RoomStatus.create("occupied", "hotel", "OCCUPIED", "Occupied", null, 0, now)
        val dirty = RoomStatus.create("dirty", "hotel", "DIRTY", "Dirty", null, 0, now)
        val room = Room.create("room", "hotel", "101", null, "type", "floor", ready.id, now)
        val first = requireNotNull(room.occupy(ready, occupied, now)).checkout(dirty, now)
        assertEquals(2L, first.statusGeneration)
        val renamed = first.changeDetails("102", "Renamed", "type", "floor", dirty.id, now)
        assertEquals(first.statusGeneration, renamed.statusGeneration)
        assertEquals(first.statusGeneration, renamed.checkout(dirty, now).statusGeneration)
        val clean = renamed.clean(dirty, ready, now)
        val second = requireNotNull(clean.occupy(ready, occupied, now)).checkout(dirty, now)
        assertEquals(5L, second.statusGeneration)
    }

    @Test fun `room status accepts only the four operational codes on creation and update`() {
        val ready = RoomStatus.create("status", "hotel", "READY", "Ready", null, 0, now)
        for (code in listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE")) {
            assertEquals(code, RoomStatus.create("status", "hotel", code, "Status", null, 0, now).code)
            assertEquals(code, ready.changeDetails(code, "Status", null, 0, now).code)
        }
        for (code in listOf("CLEANING", "UNKNOWN", "ready", " READY", "READY ", "")) {
            assertEquals(
                PropertyFailureKind.INVALID_INPUT,
                assertThrows(PropertyFailure::class.java) {
                    RoomStatus.create("status", "hotel", code, "Status", null, 0, now)
                }.kind,
            )
            assertThrows(PropertyFailure::class.java) { ready.changeDetails(code, "Status", null, 0, now) }
        }
    }

    @Test fun `capacity permits zero and rejects negative or smaller maximums`() {
        RoomType.create("id", "hotel", "T", "Type", 0, 0, 0, 0, now = now)
        for ((adult, child, maxAdult, maxChild) in listOf(
            listOf(-1, 0, 0, 0),
            listOf(0, -1, 0, 0),
            listOf(2, 0, 1, 0),
            listOf(0, 2, 0, 1),
        )) {
            assertThrows(
                PropertyFailure::class.java,
            ) { RoomType.create("id", "hotel", "T", "Type", adult, child, maxAdult, maxChild, now = now) }
        }
    }

    @Test fun `suspension and resumption preserve ownership and refuse repeat transitions`() {
        val suspended = accommodation.changeAvailability(true, now.plusSeconds(1))
        assertEquals("suspended", suspended.status)
        assertEquals(accommodation.ownerId, suspended.ownerId)
        assertThrows(PropertyFailure::class.java) { suspended.changeAvailability(true, now.plusSeconds(2)) }
        assertEquals("active", suspended.changeAvailability(false, now.plusSeconds(2)).status)
        assertThrows(PropertyFailure::class.java) {
            Accommodation
                .rehydrate(
                    accommodation.id,
                    accommodation.ownerId,
                    accommodation.name,
                    accommodation.code,
                    accommodation.type,
                    accommodation.address,
                    accommodation.hotline,
                    accommodation.email,
                    accommodation.status,
                    now,
                    accommodation.createdAt,
                    now,
                ).changeAvailability(true, now)
        }
    }

    @Test fun `catalog deactivation preserves identifiers and cannot repeat`() {
        val floor = Floor.create("id", "hotel", "F", "Floor", 0, now = now)
        val inactive = floor.deactivate(now.plusSeconds(1))
        assertFalse(inactive.isActive)
        assertEquals("id", inactive.id)
        assertEquals("F", inactive.code)
        assertThrows(PropertyFailure::class.java) { inactive.deactivate(now.plusSeconds(2)) }
    }

    @Test fun `catalog activation restores an inactive resource and refuses an active one`() {
        val resources =
            listOf<CatalogResource>(
                Floor.create("floor", "hotel", "F", "Floor", 0, now = now),
                RoomType.create("type", "hotel", "T", "Type", 1, 0, 2, 0, now = now),
                RoomStatus.create("status", "hotel", "READY", "Status", null, 0, now = now),
                Room.create("room", "hotel", "R", null, "type", "floor", "status", now = now),
            )
        for (resource in resources) {
            assertThrows(PropertyFailure::class.java) { resource.activate(now.plusSeconds(1)) }
            val restored = resource.deactivate(now.plusSeconds(1)).activate(now.plusSeconds(2))
            assertTrue(restored.isActive)
            assertEquals(resource.id, restored.id)
            assertEquals(resource.code, restored.code)
            assertEquals(resource.createdAt, restored.createdAt)
            assertEquals(now.plusSeconds(2), restored.updatedAt)
            assertEquals(resource::class, restored::class)
            assertThrows(PropertyFailure::class.java) { restored.activate(now.plusSeconds(3)) }
        }
    }

    @Test fun `checkout targets scoped active dirty status and repeated transition keeps timestamp`() {
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "occupied", now)
        val dirty = RoomStatus.create("dirty", "hotel", "DIRTY", "Dirty", null, 0, now)
        val changed = room.checkout(dirty, now.plusSeconds(1))
        assertEquals("dirty", changed.roomStatusId)
        assertEquals(changed, changed.checkout(dirty, now.plusSeconds(2)))
        assertThrows(PropertyFailure::class.java) { room.checkout(dirty.deactivate(now), now) }
        assertThrows(
            PropertyFailure::class.java,
        ) { room.checkout(RoomStatus.create("foreign", "other", "DIRTY", "Dirty", null, 0, now), now) }
        assertThrows(
            PropertyFailure::class.java,
        ) { room.checkout(RoomStatus.create("ready", "hotel", "READY", "Ready", null, 0, now), now) }
    }

    @Test fun `cleaning readies only a dirty room with a scoped active ready status`() {
        val dirty = RoomStatus.create("dirty", "hotel", "DIRTY", "Dirty", null, 0, now)
        val maintenance = RoomStatus.create("maintenance", "hotel", "MAINTENANCE", "Maintenance", null, 0, now)
        val ready = RoomStatus.create("ready", "hotel", "READY", "Ready", null, 0, now)
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "dirty", now)
        val cleaned = room.clean(dirty, ready, now.plusSeconds(1))
        assertEquals("ready", cleaned.roomStatusId)
        assertEquals(now.plusSeconds(1), cleaned.updatedAt)
        val kept = Room.create("room", "hotel", "R", null, "type", "floor", "maintenance", now)
        assertEquals(kept, kept.clean(maintenance, ready, now.plusSeconds(1)))
        assertEquals(room, room.clean(maintenance, ready, now.plusSeconds(1)))
        assertThrows(PropertyFailure::class.java) { room.clean(dirty, ready.deactivate(now), now) }
        assertThrows(PropertyFailure::class.java) { room.clean(dirty, dirty, now) }
    }

    @Test fun `a reversed check-in readies only an occupied room with a scoped active ready status`() {
        val occupied = RoomStatus.create("occupied", "hotel", "OCCUPIED", "Occupied", null, 0, now)
        val maintenance = RoomStatus.create("maintenance", "hotel", "MAINTENANCE", "Maintenance", null, 0, now)
        val ready = RoomStatus.create("ready", "hotel", "READY", "Ready", null, 0, now)
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "occupied", now)
        val vacated = room.vacate(occupied, ready, now.plusSeconds(1))
        assertEquals("ready", vacated.roomStatusId)
        assertEquals(now.plusSeconds(1), vacated.updatedAt)
        // A room someone set to another status meanwhile keeps it.
        val kept = Room.create("room", "hotel", "R", null, "type", "floor", "maintenance", now)
        assertEquals(kept, kept.vacate(maintenance, ready, now.plusSeconds(1)))
        assertEquals(room, room.vacate(maintenance, ready, now.plusSeconds(1)))
        assertThrows(PropertyFailure::class.java) { room.vacate(occupied, ready.deactivate(now), now) }
        assertThrows(PropertyFailure::class.java) { room.vacate(occupied, occupied, now) }
        assertThrows(
            PropertyFailure::class.java,
        ) { room.vacate(occupied, RoomStatus.create("foreign", "other", "READY", "Ready", null, 0, now), now) }
    }
}
