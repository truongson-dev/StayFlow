package com.diid.stayflow.agency.adapter.outbound.persistence

import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

class JdbcAgencyWorkspaceRepository(
    private val jdbc: JdbcTemplate,
) : AgencyWorkspaceRepository {
    override fun organization(
        id: String,
        lock: Boolean,
    ): AgencyOrganization? =
        jdbc
            .query(
                "select * from agency_organizations where id=?" + if (lock) " for update" else "",
                { r, _ -> organization(r) },
                id,
            ).singleOrNull()

    override fun organizations(
        offset: Int,
        limit: Int,
    ): Map<String, String> =
        jdbc
            .query("select id,name from agency_organizations order by name,id limit ? offset ?", { row, _ ->
                row.getString("id") to
                    row.getString("name")
            }, limit, offset)
            .toMap()

    override fun listOrganizations(
        offset: Int,
        limit: Int,
    ) = jdbc.query(
        "select * from agency_organizations order by created_at,id limit ? offset ?",
        { r, _ -> organization(r) },
        limit,
        offset,
    )

    override fun activeOrganizations() =
        jdbc.query(
            "select * from agency_organizations where is_active order by created_at,id",
            { r, _ -> organization(r) },
        )

    override fun currentMembership(accountId: String): AgencyMembership? =
        jdbc
            .query(
                "select * from agency_memberships where account_id=? and ended_at is null",
                { r, _ -> membership(r) },
                accountId,
            ).singleOrNull()

    override fun roster(organizationId: String): List<AgencyMembership> =
        jdbc.query(
            "select * from agency_memberships where organization_id=? order by joined_at,id",
            { r, _ -> membership(r) },
            organizationId,
        )

    override fun create(
        organization: AgencyOrganization,
        administrator: AgencyMembership,
    ) {
        jdbc.update(
            "insert into agency_organizations(id,name,is_active,created_at,updated_at,email,phone) values (?,?,?,?,?,?,?)",
            organization.id,
            organization.name,
            organization.active,
            Timestamp.from(organization.createdAt),
            Timestamp.from(organization.updatedAt),
            organization.email,
            organization.phone,
        )
        jdbc.update(
            "insert into agency_memberships(id,organization_id,account_id,is_administrator,joined_at,ended_at,role_code) values (?,?,?,?,?,?,?)",
            administrator.id,
            administrator.organizationId,
            administrator.accountId,
            administrator.administrator,
            Timestamp.from(administrator.joinedAt),
            null,
            administrator.role.name,
        )
    }

    override fun saveOrganization(organization: AgencyOrganization) {
        val updated =
            jdbc.update(
                "update agency_organizations set name=?,is_active=?,updated_at=?,email=?,phone=? where id=?",
                organization.name,
                organization.active,
                Timestamp.from(organization.updatedAt),
                organization.email,
                organization.phone,
                organization.id,
            )
        if (updated != 1) conflict("Agency organization is unavailable", "AGENCY_ORGANIZATION_CHANGED")
    }

    override fun join(membership: AgencyMembership) {
        jdbc.update(
            "insert into agency_memberships(id,organization_id,account_id,is_administrator,joined_at,role_code) values (?,?,?,?,?,?)",
            membership.id,
            membership.organizationId,
            membership.accountId,
            membership.administrator,
            Timestamp.from(membership.joinedAt),
            membership.role.name,
        )
    }

    override fun save(membership: AgencyMembership) {
        val updated =
            jdbc.update(
                "update agency_memberships set is_administrator=?,ended_at=?,role_code=? where id=? and organization_id=? and ended_at is null",
                membership.administrator,
                membership.endedAt?.let(Timestamp::from),
                membership.role.name,
                membership.id,
                membership.organizationId,
            )
        if (updated != 1) conflict("Membership changed concurrently", "AGENCY_MEMBERSHIP_CHANGED")
    }

    override fun assignedAccommodationIds(membershipId: String): Set<String> =
        jdbc
            .queryForList(
                "select distinct accommodation_id from agency_client_assignments where membership_id=? and ends_at is null and accommodation_id is not null",
                String::class.java,
                membershipId,
            ).filterNotNull()
            .toSet()

    override fun assignedTrialRequestIds(membershipId: String): Set<String> =
        jdbc
            .queryForList(
                "select distinct trial_request_id from agency_client_assignments where membership_id=? and ends_at is null and trial_request_id is not null",
                String::class.java,
                membershipId,
            ).filterNotNull()
            .toSet()

    override fun appendActivity(
        id: String,
        organizationId: String,
        actorAccountId: String,
        action: String,
        targetId: String,
        at: Instant,
    ) {
        jdbc.update(
            "insert into agency_activity_events(id,organization_id,actor_account_id,action,target_id,occurred_at) values (?,?,?,?,?,?)",
            id,
            organizationId,
            actorAccountId,
            action,
            targetId,
            Timestamp.from(at),
        )
    }

    private fun organization(row: ResultSet) =
        AgencyOrganization(
            row.getString("id"),
            row.getString("name"),
            row.getBoolean("is_active"),
            row.getTimestamp("created_at").toInstant(),
            row.getTimestamp("updated_at").toInstant(),
            row.getString("email"),
            row.getString("phone"),
        )

    private fun membership(row: ResultSet) =
        AgencyMembership(
            row.getString("id"),
            row.getString("organization_id"),
            row.getString("account_id"),
            row.getBoolean("is_administrator"),
            row.getTimestamp("joined_at").toInstant(),
            row.getTimestamp("ended_at")?.toInstant(),
            AgencyMemberRole
                .valueOf(row.getString("role_code")),
        )
}
