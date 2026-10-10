package com.diid.stayflow.agency

import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.service.AgencyMembershipPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class AgencyMembershipPolicyTest {
    private val now = Instant.parse("2026-10-26T00:00:00Z")
    private val organization = AgencyOrganization("org", "Agency", true, now, now, "contact@example.test")
    private val policy = AgencyMembershipPolicy()

    private fun member(
        id: String,
        admin: Boolean = true,
        org: String = "org",
    ) = AgencyMembership(id, org, "account-$id", admin, now)

    @Test fun `last administrator cannot leave or lose administration`() {
        val admin = member("admin")
        val failure =
            assertThrows(AgencyFailure::class.java) {
                policy.requireCanEndOrDemote(admin, listOf(admin, member("consultant", false)))
            }
        assertEquals("AGENCY_LAST_ADMINISTRATOR", failure.code)
    }

    @Test fun `another organization admin and ended admins cannot satisfy succession`() {
        val admin = member("admin")
        assertThrows(AgencyFailure::class.java) {
            policy.requireCanEndOrDemote(admin, listOf(admin, member("foreign", org = "other"), member("ended").end(now)))
        }
        policy.requireCanEndOrDemote(admin, listOf(admin, member("successor")))
    }

    @Test fun `only active administrators of active matching organizations can manage roster`() {
        policy.requireAdministrator(organization, member("admin"))
        listOf(member("consultant", false), member("foreign", org = "other"), member("ended").end(now)).forEach {
            assertThrows(AgencyFailure::class.java) { policy.requireAdministrator(organization, it) }
        }
        assertThrows(AgencyFailure::class.java) { policy.requireAdministrator(organization.changeStatus(false, now), member("admin")) }
    }

    @Test fun `ending membership is idempotent and cannot be backdated before joining`() {
        val member = member("one")
        assertThrows(AgencyFailure::class.java) { member.end(now.minusNanos(1)) }
        val ended = member.end(now)
        assertFalse(ended.active)
        assertSame(ended, ended.end(now.plusSeconds(1)))
        assertThrows(AgencyFailure::class.java) { ended.changeRole(AgencyMemberRole.ADMINISTRATOR) }
    }

    @Test fun `invalid organization and membership identity are rejected`() {
        assertThrows(AgencyFailure::class.java) { AgencyMembership("m", "", "a", true, now) }
        assertThrows(AgencyFailure::class.java) { organization.updateProfile("  ", organization.email, null, now) }
    }
}
