package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.service.RoomOperationalPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class RoomOperationalPolicyTest {
    private val now = Instant.parse("2026-10-10T00:00:00Z")
    private val ready = status("READY")
    private val dirty = status("DIRTY")
    private val occupied = status("OCCUPIED")
    private val room = Room.create("room", "hotel", "101", null, "type", "floor", ready.id, now)

    private fun status(code: String) = RoomStatus.create(code, "hotel", code, code, null, 0, now)

    @Test fun `manual changes preserve occupancy even if catalog and stay disagree`() {
        val recordedOccupied = Room.create("room", "hotel", "101", null, "type", "floor", occupied.id, now)
        for ((existing, current, target, inHouse) in listOf(
            Facts(room, ready, occupied, false),
            Facts(room, ready, dirty, true),
            Facts(recordedOccupied, occupied, ready, false),
        )) {
            assertEquals(
                "PROPERTY_ROOM_OCCUPANCY_MANAGED",
                assertThrows(PropertyFailure::class.java) {
                    RoomOperationalPolicy.change(existing, current, target, inHouse, now, now)
                }.code,
            )
        }
    }

    @Test fun `manual version advances at fixed clock and stale replay cannot undo it`() {
        val changed = RoomOperationalPolicy.change(room, ready, dirty, false, now, now)
        assertEquals(now.plusNanos(1000), changed.updatedAt)
        assertEquals(1L, changed.statusGeneration)
        assertEquals(
            "PROPERTY_ROOM_STALE",
            assertThrows(PropertyFailure::class.java) {
                RoomOperationalPolicy.change(changed, dirty, ready, false, now, now)
            }.code,
        )
        assertSame(changed, RoomOperationalPolicy.change(changed, dirty, dirty, false, changed.updatedAt, now))
        assertThrows(PropertyFailure::class.java) {
            RoomOperationalPolicy.change(changed, dirty, ready.deactivate(now), false, changed.updatedAt, now)
        }
    }

    @Test fun `automatic cleaning invalidates a previously opened manual form even at the same clock tick`() {
        val old = Room.create("room", "hotel", "101", null, "type", "floor", dirty.id, now)
        val cleaned = old.clean(dirty, ready, now)
        assertEquals(now.plusNanos(1000), cleaned.updatedAt)
        assertEquals(
            "PROPERTY_ROOM_STALE",
            assertThrows(PropertyFailure::class.java) {
                RoomOperationalPolicy.change(cleaned, ready, status("MAINTENANCE"), false, now, now)
            }.code,
        )
    }

    @Test fun `operator needs a reason and external PMS remains authoritative`() {
        assertEquals("Inspected", RoomOperationalPolicy.reason("  Inspected  "))
        for (reason in listOf(" ", "x".repeat(501))) {
            assertThrows(PropertyFailure::class.java) { RoomOperationalPolicy.reason(reason) }
        }
        RoomOperationalPolicy.requireNative(true)
        assertEquals(
            "PROPERTY_PMS_STATUS_MANAGED",
            assertThrows(PropertyFailure::class.java) { RoomOperationalPolicy.requireNative(false) }.code,
        )
    }

    private data class Facts(
        val room: Room,
        val current: RoomStatus,
        val target: RoomStatus,
        val inHouse: Boolean,
    )
}
