package com.diid.stayflow.agency

import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.model.AgencyAccount
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class AgencyAccountTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")

    @Test fun `registration normalizes profile without hotel scope or invitation state`() {
        val account = AgencyAccount.register("agency-1", " Agency@Example.test ", " Agency ", "  ", now)
        assertEquals("agency@example.test", account.email)
        assertEquals("Agency", account.name)
        assertNull(account.phone)
        assertTrue(account.active)
    }

    @Test fun `deactivation and profile changes retain identity and creation time`() {
        val original = AgencyAccount.register("agency-1", "agency@example.test", "Agency", null, now)
        val changed =
            original
                .changeStatus(false, now.plusSeconds(1))
                .updateProfile(" New name ", " NEW@example.test ", " 123 ", now.plusSeconds(2))
        assertEquals(original.id, changed.id)
        assertEquals(now, changed.createdAt)
        assertEquals(now.plusSeconds(2), changed.updatedAt)
        assertFalse(changed.active)
        assertTrue(original.active)
        assertEquals("new@example.test", changed.email)
        assertEquals("123", changed.phone)
    }

    @Test fun `invalid profile is rejected by the domain`() {
        for (email in listOf("invalid", "a@@example.test", ".a@example.test", "a@-example.test")) {
            assertThrows(AgencyFailure::class.java) { AgencyAccount.register("agency-1", email, "Agency", null, now) }
        }
        assertThrows(AgencyFailure::class.java) { AgencyAccount.register("agency-1", "a@example.test", " ", null, now) }
    }
}
