package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.outbound.ReadAgencyClientContext
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import java.time.Instant

/** Shared by removal and suspension; the caller holds the organization lock. */
class AgencyMemberHandover(
    private val assignments: AgencyAssignmentRepository,
    private val clients: ReadAgencyClientContext,
) {
    fun requireCompleted(
        member: AgencyMembership,
        now: Instant,
    ) {
        val assigned = assignments.forMember(member.id).sortedBy { it.kind.name + ":" + it.targetId }
        assigned.forEach { assignment ->
            val client = clients.read(assignment.kind, assignment.targetId, true)
            if (client?.organizationId == member.organizationId && client.assignable) {
                conflict("Hand over assigned customers before suspending or removing this member", "AGENCY_HANDOVER_REQUIRED")
            }
        }
        // Closed prospects and customers transferred out never trap a former employee in the team.
        assigned.forEach { assignments.save(it.end(now)) }
    }
}
