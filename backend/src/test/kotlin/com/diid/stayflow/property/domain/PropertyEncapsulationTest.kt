package com.diid.stayflow.property.domain

import com.diid.stayflow.property.adapter.outbound.persistence.mapper.AccommodationPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.FloorPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomStatusPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomTypePersistenceMapper
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class PropertyEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")

    @Test fun `aggregate construction and state mutation are not public`() {
        for (type in listOf(Accommodation::class.java, Floor::class.java, RoomType::class.java, RoomStatus::class.java, Room::class.java)) {
            assertTrue(type.declaredConstructors.filterNot { it.isSynthetic }.all { Modifier.isPrivate(it.modifiers) }, type.name)
            assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("set") }, type.name)
            assertTrue(type.declaredFields.filterNot { Modifier.isStatic(it.modifiers) }.all { Modifier.isFinal(it.modifiers) }, type.name)
        }
    }

    @Test fun `typed detail changes retain identity lifecycle and creation time`() {
        val floor = Floor.create("floor", "hotel", "F", "Floor", 0, now)
        val type = RoomType.create("type", "hotel", "T", "Type", 1, 0, 2, 1, now)
        val status = RoomStatus.create("status", "hotel", "READY", "Status", null, 0, now)
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "status", now)
        val changed =
            listOf(
                floor.changeDetails("F2", "Second", 2, now.plusSeconds(1)),
                type.changeDetails("T2", "Suite", 2, 0, 3, 1, now.plusSeconds(1)),
                status.changeDetails("OCCUPIED", "Occupied", "In use", 2, now.plusSeconds(1)),
                room.changeDetails("R2", "Room", "type2", "floor2", "status2", now.plusSeconds(1)),
            )
        for ((before, after) in listOf(floor, type, status, room).zip(changed)) {
            assertEquals(before.id, after.id)
            assertEquals(before.accommodationId, after.accommodationId)
            assertEquals(before.createdAt, after.createdAt)
            assertTrue(after.isActive)
            assertEquals(now.plusSeconds(1), after.updatedAt)
        }
        assertThrows(PropertyFailure::class.java) { floor.deactivate(now).changeDetails("F", "Floor", 0, now) }
        assertThrows(PropertyFailure::class.java) { type.deactivate(now).changeDetails("T", "Type", 1, 0, 2, 1, now) }
        assertThrows(PropertyFailure::class.java) { status.deactivate(now).changeDetails("READY", "Status", null, 0, now) }
        assertThrows(PropertyFailure::class.java) { room.deactivate(now).changeDetails("R", null, "type", "floor", "status", now) }
        assertThrows(PropertyFailure::class.java) { type.changeDetails("T", "Type", 3, 0, 2, 1, now) }
    }

    @Test fun `persistence restores inactive and deleted history with state equality`() {
        val hotel =
            Accommodation.rehydrate(
                "hotel",
                "owner",
                "Hotel",
                "H",
                "hotel",
                null,
                null,
                null,
                "suspended",
                now,
                now.minusSeconds(60),
                now,
                "agency",
                "Europe/Paris",
                "StayFlow",
            )
        val floor = Floor.create("floor", "hotel", "F", "Floor", 0, now).deactivate(now.plusSeconds(1))
        val type = RoomType.create("type", "hotel", "T", "Type", 1, 0, 2, 0, now).deactivate(now)
        val status = RoomStatus.create("status", "hotel", "READY", "Status", null, 0, now).deactivate(now)
        val room = Room.create("room", "hotel", "R", null, "type", "floor", "status", now).deactivate(now)
        val restored =
            listOf(
                AccommodationPersistenceMapper().run { toDomain(toEntity(hotel)) },
                FloorPersistenceMapper().run { toDomain(toEntity(floor)) },
                RoomTypePersistenceMapper().run { toDomain(toEntity(type)) },
                RoomStatusPersistenceMapper().run { toDomain(toEntity(status)) },
                RoomPersistenceMapper().run { toDomain(toEntity(room)) },
            )
        for ((before, after) in listOf(hotel, floor, type, status, room).zip(restored)) {
            assertNotSame(before, after)
            assertEquals(before, after)
            assertEquals(before.hashCode(), after.hashCode())
        }
    }
}
