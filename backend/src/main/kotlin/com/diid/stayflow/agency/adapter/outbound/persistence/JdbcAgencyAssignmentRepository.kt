package com.diid.stayflow.agency.adapter.outbound.persistence

import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.model.AgencyClientAssignment
import com.diid.stayflow.agency.domain.model.AgencyClientKind
import com.diid.stayflow.agency.domain.model.AgencyResponsibility
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

class JdbcAgencyAssignmentRepository(
    private val jdbc: JdbcTemplate,
) : AgencyAssignmentRepository {
    override fun current(
        kind: AgencyClientKind,
        targetId: String,
    ): List<AgencyClientAssignment> {
        val column = if (kind == AgencyClientKind.ACCOMMODATION) "accommodation_id" else "trial_request_id"
        return jdbc.query("select * from agency_client_assignments where $column=? and ends_at is null order by responsibility", { r, _ ->
            AgencyClientAssignment(
                r.getString("id"),
                r.getString("organization_id"),
                r.getString("membership_id"),
                kind,
                targetId,
                AgencyResponsibility.valueOf(r.getString("responsibility")),
                r.getString("assigned_by_membership_id"),
                r.getTimestamp("starts_at").toInstant(),
                r.getTimestamp("ends_at")?.toInstant(),
            )
        }, targetId)
    }

    override fun forMember(membershipId: String): List<AgencyClientAssignment> =
        jdbc.query("select * from agency_client_assignments where membership_id=? and ends_at is null order by id", { r, _ ->
            val hotel = r.getString("accommodation_id")
            AgencyClientAssignment(
                r.getString("id"),
                r.getString("organization_id"),
                membershipId,
                if (hotel != null) AgencyClientKind.ACCOMMODATION else AgencyClientKind.TRIAL_REQUEST,
                hotel ?: r.getString("trial_request_id"),
                AgencyResponsibility.valueOf(r.getString("responsibility")),
                r.getString("assigned_by_membership_id"),
                r.getTimestamp("starts_at").toInstant(),
            )
        }, membershipId)

    override fun endOrganizationClients(
        organizationId: String,
        now: java.time.Instant,
    ) {
        jdbc.update(
            "update agency_client_assignments set ends_at=? where organization_id=? and accommodation_id is not null and ends_at is null",
            Timestamp.from(now),
            organizationId,
        )
    }

    override fun save(assignment: AgencyClientAssignment) {
        if (assignment.endsAt != null) {
            val changed =
                jdbc.update(
                    "update agency_client_assignments set ends_at=? where id=? and ends_at is null",
                    Timestamp.from(assignment.endsAt),
                    assignment.id,
                )
            if (changed != 1) conflict("Assignment has changed", "AGENCY_ASSIGNMENT_CHANGED")
        } else {
            jdbc.update(
                """insert into agency_client_assignments(id,organization_id,membership_id,accommodation_id,
                trial_request_id,responsibility,assigned_by_membership_id,starts_at) values (?,?,?,?,?,?,?,?)""",
                assignment.id,
                assignment.organizationId,
                assignment.membershipId,
                assignment.targetId.takeIf { assignment.kind == AgencyClientKind.ACCOMMODATION },
                assignment.targetId.takeIf { assignment.kind == AgencyClientKind.TRIAL_REQUEST },
                assignment.responsibility.name,
                assignment.assignedByMembershipId,
                Timestamp.from(assignment.startsAt),
            )
        }
    }
}
