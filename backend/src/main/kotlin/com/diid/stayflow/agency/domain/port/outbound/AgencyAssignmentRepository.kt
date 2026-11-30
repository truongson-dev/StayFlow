package com.diid.stayflow.agency.domain.port.outbound

import com.diid.stayflow.agency.domain.model.AgencyClientAssignment
import com.diid.stayflow.agency.domain.model.AgencyClientKind

interface AgencyAssignmentRepository {
    fun current(
        kind: AgencyClientKind,
        targetId: String,
    ): List<AgencyClientAssignment>

    fun forMember(membershipId: String): List<AgencyClientAssignment>

    fun endOrganizationClients(
        organizationId: String,
        now: java.time.Instant,
    )

    fun save(assignment: AgencyClientAssignment)
}
