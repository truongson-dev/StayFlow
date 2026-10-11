package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.AssignAgencyClientCommand
import com.diid.stayflow.agency.application.port.inbound.ManageAgencyAssignmentsUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.port.outbound.ReadAgencyClientContext
import com.diid.stayflow.agency.application.result.AgencyClientAssignmentResult
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.model.AgencyClientAssignment
import com.diid.stayflow.agency.domain.model.AgencyClientKind
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyResponsibility
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.agency.domain.service.AgencyMembershipPolicy
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

class AgencyAssignmentsService(
    private val work: AgencyUnitOfWork,
    private val identity: AgencyIdentity,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
    private val assignments: AgencyAssignmentRepository,
    private val clients: ReadAgencyClientContext,
    private val clock: Clock,
    private val permissions: AgencyAuthorization,
) : ManageAgencyAssignmentsUseCase {
    override fun list(
        kind: String,
        targetId: String,
    ) = work.execute {
        val scope = scope(kind, targetId, false)
        val member = scope.second
        val rows = assignments.current(scope.first, targetId).filter { it.organizationId == member.organizationId }
        if (!member.administrator && rows.none { it.membershipId == member.id }) forbidden()
        results(rows, workspace.roster(member.organizationId))
    }

    override fun assign(command: AssignAgencyClientCommand) =
        work.execute {
            val (kind, member) = scope(command.kind, command.targetId, true)
            val responsibility =
                AgencyResponsibility.entries.find { it.name == command.responsibility }
                    ?: invalid("Unknown assignment responsibility")
            val roster = workspace.roster(member.organizationId)
            val target =
                command.membershipId?.let { id ->
                    roster.find { it.id == id && it.active && accounts.find(it.accountId)?.active == true }
                        ?: conflict("Choose an active member of this Agency", "AGENCY_ACCOUNT_INACTIVE")
                }
            val rows = assignments.current(kind, command.targetId)
            val prior = rows.singleOrNull { it.responsibility == responsibility }
            val visiblePrior = prior?.takeIf { it.organizationId == member.organizationId }
            if (visiblePrior?.id != command.expectedAssignmentId) conflict("Assignment has changed", "AGENCY_ASSIGNMENT_CHANGED")
            if (visiblePrior?.membershipId ==
                target?.id
            ) {
                return@execute results(rows.filter { it.organizationId == member.organizationId }, roster)
            }
            val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
            // A customer transferred to this Agency may still have a historic assignment in the previous Agency.
            // The resource lock and current organization check above authorize ending it, never reading its history.
            prior?.let { assignments.save(it.end(now)) }
            target?.let {
                assignments.save(
                    AgencyClientAssignment(
                        UUID.randomUUID().toString(),
                        member.organizationId,
                        it.id,
                        kind,
                        command.targetId,
                        responsibility,
                        member.id,
                        now,
                    ),
                )
            }
            workspace.appendActivity(
                UUID.randomUUID().toString(),
                member.organizationId,
                member.accountId,
                "CLIENT_" + responsibility.name,
                command.targetId,
                now,
            )
            results(assignments.current(kind, command.targetId).filter { it.organizationId == member.organizationId }, roster)
        }

    private fun scope(
        kindCode: String,
        targetId: String,
        writing: Boolean,
    ): Pair<AgencyClientKind, AgencyMembership> {
        val kind = AgencyClientKind.entries.find { it.name == kindCode } ?: invalid("Unknown client kind")
        if (targetId.isBlank()) invalid("Client is required")
        val actor = identity.current()
        if (actor.type != "AGENCY") forbidden()
        permissions.require(
            actor,
            if (kind ==
                AgencyClientKind.ACCOMMODATION
            ) {
                AgencyCapability.CLIENT_READ
            } else {
                AgencyCapability.TRIAL_READ
            },
        )
        if (writing) permissions.require(actor, AgencyCapability.ASSIGN_CLIENTS)
        val previous = workspace.currentMembership(actor.id) ?: forbidden()
        val organization = workspace.organization(previous.organizationId, writing) ?: forbidden()
        val member = workspace.currentMembership(actor.id) ?: forbidden()
        if (writing) AgencyMembershipPolicy().requireAdministrator(organization, member) else organization.requireActive()
        if (member.organizationId != organization.id) forbidden()
        val client = clients.read(kind, targetId, writing) ?: missing()
        if (client.organizationId != organization.id) forbidden()
        if (writing && !client.assignable) conflict("Client is no longer assignable", "AGENCY_CLIENT_UNAVAILABLE")
        return kind to member
    }

    private fun results(
        rows: List<AgencyClientAssignment>,
        roster: List<AgencyMembership>,
    ) = rows.mapNotNull { row ->
        val member = roster.find { it.id == row.membershipId } ?: return@mapNotNull null
        val account = accounts.find(member.accountId) ?: return@mapNotNull null
        AgencyClientAssignmentResult(row.id, member.id, account.id, account.name, row.responsibility.name, row.startsAt)
    }
}
