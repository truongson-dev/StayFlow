package com.diid.stayflow.staff

import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfilePersistenceMapper
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.WorkShiftPersistenceMapper
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.model.WorkShift
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class StaffEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00.123456Z")

    @Test fun `staff and shift lifecycle cannot be supplied through public constructors or copy`() {
        for (type in listOf(StaffProfile::class.java, WorkShift::class.java)) {
            assertTrue(type.declaredConstructors.filterNot { it.isSynthetic }.all { Modifier.isPrivate(it.modifiers) })
            assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("set") })
            assertTrue(type.declaredFields.filterNot { Modifier.isStatic(it.modifiers) }.all { Modifier.isFinal(it.modifiers) })
        }
        val profile = StaffProfile.register("staff", "hotel", "staff@example.com", "Staff", null, now)
        assertTrue(profile.active)
        val inactive = profile.changeStatus(false, now.plusSeconds(1))
        assertFalse(inactive.active)
        assertEquals(profile.id, inactive.id)
        assertEquals(profile.accommodationId, inactive.accommodationId)
        assertEquals(profile.email, inactive.email)
        assertEquals(profile.createdAt, inactive.createdAt)
        assertEquals(inactive, StaffProfilePersistenceMapper().run { toDomain(toEntity(inactive)) })
    }

    @Test fun `historical shift duration and closure survive persistence without applying start policy`() {
        val mapper = WorkShiftPersistenceMapper()
        val legacy =
            WorkShift.rehydrate(
                "legacy",
                "hotel",
                "staff",
                now,
                now.plusSeconds(6 * 3600),
                now.plusSeconds(600),
                "MANUAL",
                now,
                now.plusSeconds(600),
            )
        val expired = WorkShift.start("expired", "hotel", "staff", 4, now).close(now.plusSeconds(4 * 3600), true)
        val closedWithoutReason =
            WorkShift.rehydrate(
                "legacy-null-reason",
                "hotel",
                "staff",
                now,
                now.plusSeconds(6 * 3600),
                now.plusSeconds(600),
                null,
                now,
                now.plusSeconds(600),
            )
        for (history in listOf(legacy, expired, closedWithoutReason)) {
            val restored = mapper.toDomain(mapper.toEntity(history))
            assertNotSame(history, restored)
            assertEquals(history, restored)
            assertEquals(history.hashCode(), restored.hashCode())
            assertFalse(restored.activeAt(now.plusSeconds(601)))
            assertSame(restored, restored.close(now.plusSeconds(24 * 3600), false))
        }
        assertThrows(StaffFailure::class.java) { WorkShift.start("new", "hotel", "staff", 6, now) }
    }
}
