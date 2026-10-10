package com.diid.stayflow.staff

import com.diid.stayflow.shared.testing.LoginEmailCases
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.staff.domain.model.StaffProfile
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class StaffLoginEmailTest {
    private val now = Instant.parse("2026-10-30T00:00:00Z")
    private val existing = StaffProfile.register("staff-1", "hotel-1", "staff@hotel.vn", "Staff", null, now)

    private fun register(email: String) = StaffProfile.register("staff-2", "hotel-1", email, "Staff", null, now)

    private fun refusal(action: () -> Unit): StaffFailure = assertThrows(StaffFailure::class.java) { action() }

    @Test fun `every shared case is accepted or refused as written when a member is created`() {
        assertTrue(LoginEmailCases.accepted.isNotEmpty() && LoginEmailCases.refused.isNotEmpty())
        for (email in LoginEmailCases.accepted) assertEquals(email, register(email).email, email)
        for (email in LoginEmailCases.refused) {
            val failure = refusal { register(email) }
            assertEquals("STAFF_EMAIL_INVALID", failure.code, email)
            assertEquals(StaffFailureKind.INVALID_INPUT, failure.kind, email)
            assertEquals(mapOf("field" to "email"), failure.params, email)
        }
    }

    @Test fun `every shared case is accepted or refused as written when a member's email is edited`() {
        for (email in LoginEmailCases.accepted) assertEquals(email, existing.updateProfile("Staff", email, null, now).email, email)
        for (email in LoginEmailCases.refused) {
            assertEquals("STAFF_EMAIL_INVALID", refusal { existing.updateProfile("Staff", email, null, now) }.code, email)
        }
    }

    @Test fun `an edit normalizes the address before the rule judges it`() {
        assertEquals("new@hotel.vn", existing.updateProfile(" Staff ", "  NEW@Hotel.VN ", null, now).email)
        assertEquals("STAFF_EMAIL_INVALID", refusal { existing.updateProfile("Staff", "  NEW@Hotel.C0M ", null, now) }.code)
    }

    @Test fun `an account stored before the rule still loads and keeps its status changes`() {
        val stored = StaffProfile.rehydrate("staff-3", "hotel-1", "legacy@hotel.123", "Legacy", null, true, now, now)
        assertEquals("legacy@hotel.123", stored.email)
        assertFalse(stored.changeStatus(false, now.plusSeconds(1)).active)
        for (unchanged in listOf("legacy@hotel.123", "  LEGACY@HOTEL.123  ")) {
            val updated = stored.updateProfile("Changed name", unchanged, "0900000000", now.plusSeconds(1))
            assertEquals("Changed name", updated.name)
            assertEquals("0900000000", updated.phone)
            assertEquals(stored.email, updated.email)
        }
        assertEquals("STAFF_EMAIL_INVALID", refusal { stored.updateProfile("Legacy", "other@hotel.123", null, now) }.code)
    }
}
