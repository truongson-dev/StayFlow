package com.diid.stayflow.agency

import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.agency.application.result.AgencyContactResult
import com.diid.stayflow.agency.application.service.ReadAgencyContactsService
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class ReadAgencyContactsTest {
    private val now = Instant.parse("2026-09-13T00:00:00Z")
    private val organizations =
        listOf(
            AgencyOrganization("agency-a", "Agency A", true, now, now, "a@agency.test", "0902000001"),
            AgencyOrganization("agency-b", "Agency B", true, now.plusSeconds(1), now.plusSeconds(1), "b@agency.test"),
            AgencyOrganization("agency-c", "Agency C", false, now.plusSeconds(2), now.plusSeconds(3), "c@agency.test"),
        ).associateBy { it.id }
    private val repository =
        object : AgencyWorkspaceRepository {
            override fun organization(
                id: String,
                lock: Boolean,
            ) = organizations[id]

            override fun activeOrganizations() = organizations.values.filter { it.active }

            override fun listOrganizations(
                offset: Int,
                limit: Int,
            ) = organizations.values.drop(offset).take(limit)

            override fun organizations(
                offset: Int,
                limit: Int,
            ) = listOrganizations(offset, limit).associate { it.id to it.name }

            override fun currentMembership(accountId: String): AgencyMembership? = null

            override fun roster(organizationId: String) = emptyList<AgencyMembership>()

            override fun assignedAccommodationIds(membershipId: String) = emptySet<String>()

            override fun assignedTrialRequestIds(membershipId: String) = emptySet<String>()

            override fun create(
                organization: AgencyOrganization,
                administrator: AgencyMembership,
            ): Unit = error("Read-only fixture")

            override fun saveOrganization(organization: AgencyOrganization): Unit = error("Read-only fixture")

            override fun join(membership: AgencyMembership): Unit = error("Read-only fixture")

            override fun save(membership: AgencyMembership): Unit = error("Read-only fixture")

            override fun appendActivity(
                id: String,
                organizationId: String,
                actorAccountId: String,
                action: String,
                targetId: String,
                at: Instant,
            ): Unit = error("Read-only fixture")
        }
    private val work =
        object : AgencyUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val reader = ReadAgencyContactsService(repository, work)

    @Test fun `every active Agency is a contact and inactive ones never are`() {
        assertEquals(
            listOf(
                AgencyContactResult("agency-a", "Agency A", "a@agency.test", "0902000001"),
                AgencyContactResult("agency-b", "Agency B", "b@agency.test", null),
            ),
            reader.execute(ReadAgencyContactsQuery()),
        )
    }

    @Test fun `selected ids skip unknown and inactive Agencies`() {
        assertEquals(listOf("agency-b"), reader.execute(ReadAgencyContactsQuery(setOf("agency-b", "agency-c", "missing"))).map { it.id })
        assertTrue(reader.execute(ReadAgencyContactsQuery(emptySet())).isEmpty())
    }
}
