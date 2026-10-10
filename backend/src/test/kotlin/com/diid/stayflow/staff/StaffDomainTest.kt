package com.diid.stayflow.staff
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.model.WorkShift
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class StaffDomainTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")

    @Test fun `duration deadline and early close invariants are enforced`() {
        for (hours in listOf(4, 8, 12)) {
            val shift = WorkShift.start("id", "scope", "staff", hours, now)
            assertFalse(shift.activeAt(now.minusNanos(1)))
            assertTrue(shift.activeAt(now))
            assertFalse(shift.activeAt(shift.expectedEndAt))
            assertThrows(StaffFailure::class.java) { shift.close(now.minusSeconds(1), false) }
            assertThrows(StaffFailure::class.java) { shift.close(now.plusSeconds(1), true) }
            assertEquals(shift.expectedEndAt, shift.close(shift.expectedEndAt.plusSeconds(50), true).endedAt)
            val stopped = shift.close(now.plusSeconds(30), false)
            assertEquals(stopped, stopped.close(now.plusSeconds(60), false))
        }
        assertThrows(StaffFailure::class.java) { WorkShift.start("id", "scope", "staff", 6, now) }
    }

    @Test fun `custom shift accepts every half hour from one to twelve hours with exact expiry`() {
        for (minutes in 60..720 step 30) {
            val shift = WorkShift.startForMinutes("id", "scope", "staff", minutes, now)
            assertEquals(now.plusSeconds(minutes * 60L), shift.expectedEndAt)
            assertTrue(shift.activeAt(shift.expectedEndAt.minusSeconds(1)))
            assertFalse(shift.activeAt(shift.expectedEndAt))
        }
        for (minutes in listOf(Int.MIN_VALUE, -30, 0, 30, 59, 61, 75, 719, 721, 750, 1440, Int.MAX_VALUE)) {
            assertEquals(
                "STAFF_SHIFT_DURATION_INVALID",
                assertThrows(StaffFailure::class.java) {
                    WorkShift.startForMinutes("id", "scope", "staff", minutes, now)
                }.code,
            )
        }
    }

    @Test fun `staff email boundary matches authentication credential identity maximum`() {
        fun profile(email: String) = StaffProfile.register("id", "scope", email, "Name", null, now)
        val maximum = "a".repeat(64) + "@" + "b".repeat(63) + "." + "c".repeat(63) + "." + "d".repeat(61)
        assertEquals(254, maximum.length)
        assertEquals(maximum, profile(maximum).email)
        assertThrows(StaffFailure::class.java) { profile("a$maximum") }
        assertThrows(StaffFailure::class.java) { profile("a".repeat(65) + "@example.com") }
        assertThrows(StaffFailure::class.java) { profile("a(b@example.com") }
        assertEquals("name@example.com", StaffProfile.normalizeEmail(" NAME@EXAMPLE.COM "))
    }

    @Test fun `profile editing normalizes contact details and preserves identity and status`() {
        val original = StaffProfile.register("id", "scope", "old@example.test", "Old", "840", now).changeStatus(false, now)
        val updated = original.updateProfile("  New Name  ", " NEW@EXAMPLE.TEST ", "  ", now.plusSeconds(1))
        assertEquals("New Name", updated.name)
        assertEquals("new@example.test", updated.email)
        assertNull(updated.phone)
        assertEquals(original.id, updated.id)
        assertEquals(original.accommodationId, updated.accommodationId)
        assertEquals(original.createdAt, updated.createdAt)
        assertFalse(updated.active)
        assertEquals(now.plusSeconds(1), updated.updatedAt)
        assertEquals("old@example.test", original.email)
        for ((name, email, phone) in listOf(
            Triple(" ", "new@example.test", null),
            Triple("x".repeat(201), "new@example.test", null),
            Triple("New", "invalid", null),
            Triple("New", "new@example.test", "x".repeat(51)),
        )) {
            assertThrows(StaffFailure::class.java) { original.updateProfile(name, email, phone, now) }
        }
    }

    @Test fun `staff phone preserves formatting characters and rejects letters when created or edited`() {
        val profile = StaffProfile.register("id", "scope", "old@example.test", "Old", "  +84 (90) 123.45-67  ", now)
        assertEquals("+84 (90) 123.45-67", profile.phone)
        assertNull(StaffProfile.register("blank", "scope", "blank@example.test", "Blank", "  ", now).phone)
        for (phone in listOf("090a123", "090/123/4567")) {
            val create =
                assertThrows(StaffFailure::class.java) {
                    StaffProfile.register("other", "scope", "other@example.test", "Other", phone, now)
                }
            assertEquals("INVALID_INPUT", create.code)
            val update =
                assertThrows(StaffFailure::class.java) {
                    profile.updateProfile("Old", "old@example.test", phone, now)
                }
            assertEquals("INVALID_INPUT", update.code)
        }
    }

    @Test fun `activity accepts documented target codes and rejects invented context or shift targets`() {
        for (target in setOf("STAFF", "ROOM", "RESERVATION", "CHANNEL", "ACCOMMODATION", "FLOOR", "ROOM_TYPE", "ROOM_STATUS")) {
            assertEquals(target, StaffActivity("id", "scope", "staff", null, "UPDATED", target, "target", emptyMap(), now).targetType)
        }
        for (target in setOf("STAFF_SHIFT", "PROPERTY")) {
            assertThrows(
                StaffFailure::class.java,
            ) { StaffActivity("id", "scope", "staff", "shift", "UPDATED", target, "target", emptyMap(), now) }
        }
    }

    @Test fun `overtime extends a running shift by the offered steps without a cap`() {
        val shift = WorkShift.start("id", "scope", "staff", 4, now)
        val once = shift.extend(30, now.plusSeconds(60))
        assertEquals(shift.expectedEndAt.plusSeconds(1800), once.expectedEndAt)
        assertEquals(listOf(shift.id, shift.startedAt, null), listOf(once.id, once.startedAt, once.endedAt))
        val again = once.extend(120, once.expectedEndAt.minusSeconds(1)).extend(60, once.expectedEndAt)
        assertEquals(shift.expectedEndAt.plusSeconds(1800 + 7200 + 3600), again.expectedEndAt)
        for (minutes in listOf(0, 15, 45, 90, 180, -30)) {
            assertEquals(
                "STAFF_SHIFT_EXTENSION_INVALID",
                assertThrows(StaffFailure::class.java) { shift.extend(minutes, now) }.code,
            )
        }
        for (inactive in listOf(shift.expectedEndAt, now.minusSeconds(1))) {
            assertEquals("STAFF_SHIFT_NOT_ACTIVE", assertThrows(StaffFailure::class.java) { shift.extend(30, inactive) }.code)
        }
        val stopped = shift.close(now.plusSeconds(10), false)
        assertEquals("STAFF_SHIFT_NOT_ACTIVE", assertThrows(StaffFailure::class.java) { stopped.extend(30, now.plusSeconds(20)) }.code)
    }
}
