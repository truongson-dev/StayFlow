package com.diid.stayflow.property.domain

import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.OwnerAgencyAssignment
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class OwnerAgencyAssignmentTest {
    private val now = Instant.parse("2026-10-30T00:00:00Z")

    private fun hotel(
        agency: String?,
        deleted: Boolean = false,
    ) = Accommodation.rehydrate(
        "hotel",
        "owner",
        "Hotel",
        "HOTEL",
        "hotel",
        null,
        null,
        null,
        "active",
        if (deleted) now else null,
        now,
        now,
        agency,
    )

    @Test fun `first hotel and siblings in the same organization are accepted`() {
        OwnerAgencyAssignment.requireOrganization(emptyList(), "org")
        OwnerAgencyAssignment.requireOrganization(listOf(hotel("org"), hotel("org")), "org")
        OwnerAgencyAssignment.requireOrganization(listOf(hotel(null), hotel(null)), null)
    }

    @Test fun `another organization and either direction of null mismatch are rejected`() {
        for ((existing, target) in listOf("org" to "other", "org" to null, null to "org")) {
            val error =
                assertThrows(PropertyFailure::class.java) {
                    OwnerAgencyAssignment.requireOrganization(listOf(hotel(existing)), target)
                }
            assertEquals("PROPERTY_OWNER_AGENCY_MISMATCH", error.code)
            assertEquals(PropertyFailureKind.CONFLICT, error.kind)
        }
    }

    @Test fun `deleted siblings keep their historic agency and do not restrict live hotels`() {
        OwnerAgencyAssignment.requireOrganization(listOf(hotel("old", true), hotel(null, true), hotel("org")), "org")
        assertEquals(
            "PROPERTY_ACCOMMODATION_DELETED",
            assertThrows(PropertyFailure::class.java) {
                hotel("old", true).assignAgency("org", now)
            }.code,
        )
    }

    @Test fun `a single hotel reassignment is rejected but moving all live siblings together is valid`() {
        val siblings = listOf(hotel("source"), hotel("source"), hotel("historic", true))
        val moved = siblings.first().assignAgency("target", now)
        assertThrows(PropertyFailure::class.java) {
            OwnerAgencyAssignment.requireOrganization(siblings.drop(1) + moved, "target")
        }
        OwnerAgencyAssignment.requireOrganization(
            siblings.map {
                if (it.deletedAt == null) it.assignAgency("target", now) else it
            },
            "target",
        )
    }
}
