package com.diid.stayflow.agency

import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.shared.testing.LoginEmailCases
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class AgencyLoginEmailTest {
    private val now = Instant.parse("2026-10-30T00:00:00Z")
    private val existing = AgencyAccount.register("agency-1", "agency@partner.vn", "Agency", null, now)

    private fun register(email: String) = AgencyAccount.register("agency-2", email, "Agency", null, now)

    private fun refusal(action: () -> Unit): AgencyFailure = assertThrows(AgencyFailure::class.java) { action() }

    @Test fun `every shared case is accepted or refused as written when an account is created`() {
        assertTrue(LoginEmailCases.accepted.isNotEmpty() && LoginEmailCases.refused.isNotEmpty())
        for (email in LoginEmailCases.accepted) assertEquals(email, register(email).email, email)
        for (email in LoginEmailCases.refused) {
            val failure = refusal { register(email) }
            assertEquals("AGENCY_EMAIL_INVALID", failure.code, email)
            assertEquals(AgencyFailureKind.INVALID_INPUT, failure.kind, email)
            assertEquals(mapOf("field" to "email"), failure.params, email)
        }
    }

    @Test fun `every shared case is accepted or refused as written when an account's email is edited`() {
        for (email in LoginEmailCases.accepted) assertEquals(email, existing.updateProfile("Agency", email, null, now).email, email)
        for (email in LoginEmailCases.refused) {
            assertEquals("AGENCY_EMAIL_INVALID", refusal { existing.updateProfile("Agency", email, null, now) }.code, email)
        }
    }

    @Test fun `registration normalizes the address before the rule judges it`() {
        assertEquals("new@partner.vn", register("  NEW@Partner.VN ").email)
        assertEquals("AGENCY_EMAIL_INVALID", refusal { register("  NEW@Partner.C0M ") }.code)
    }

    @Test fun `an account stored before the rule still loads and keeps its status changes`() {
        val stored = AgencyAccount.rehydrate("agency-3", "legacy@partner.123", "Legacy", null, true, now, now)
        assertEquals("legacy@partner.123", stored.email)
        assertFalse(stored.changeStatus(false, now.plusSeconds(1)).active)
        for (unchanged in listOf("legacy@partner.123", "  LEGACY@PARTNER.123  ")) {
            val updated = stored.updateProfile("Changed name", unchanged, "0900000000", now.plusSeconds(1))
            assertEquals("Changed name", updated.name)
            assertEquals("0900000000", updated.phone)
            assertEquals(stored.email, updated.email)
        }
        assertEquals("AGENCY_EMAIL_INVALID", refusal { stored.updateProfile("Legacy", "other@hotel.123", null, now) }.code)
    }

    @Test fun `an organization contact address keeps its own, older rule`() {
        val organization = AgencyOrganization("org-1", "Partner", true, now, now, "contact@partner.123")
        assertEquals("other@partner.1", organization.updateProfile("Partner", "other@partner.1", null, now).email)
    }
}
