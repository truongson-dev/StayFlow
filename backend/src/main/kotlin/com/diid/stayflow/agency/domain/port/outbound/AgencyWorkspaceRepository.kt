package com.diid.stayflow.agency.domain.port.outbound

import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import java.time.Instant

interface AgencyWorkspaceRepository {
    fun organization(
        id: String,
        lock: Boolean = false,
    ): AgencyOrganization?

    fun organizations(
        offset: Int,
        limit: Int,
    ): Map<String, String>

    fun listOrganizations(
        offset: Int,
        limit: Int,
    ): List<AgencyOrganization>

    fun activeOrganizations(): List<AgencyOrganization>

    fun currentMembership(accountId: String): AgencyMembership?

    fun roster(organizationId: String): List<AgencyMembership>

    fun create(
        organization: AgencyOrganization,
        administrator: AgencyMembership,
    )

    fun saveOrganization(organization: AgencyOrganization)

    fun join(membership: AgencyMembership)

    fun save(membership: AgencyMembership)

    fun assignedAccommodationIds(membershipId: String): Set<String>

    fun assignedTrialRequestIds(membershipId: String): Set<String>

    fun appendActivity(
        id: String,
        organizationId: String,
        actorAccountId: String,
        action: String,
        targetId: String,
        at: Instant,
    )
}
