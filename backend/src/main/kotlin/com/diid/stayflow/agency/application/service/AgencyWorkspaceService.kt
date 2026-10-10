package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.ChangeAgencyMemberCommand
import com.diid.stayflow.agency.application.port.inbound.ChangeAgencyMemberUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyWorkspaceUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.result.AgencyWorkspaceResult
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.agency.domain.service.AgencyMembershipPolicy
import java.time.Clock
import java.util.UUID

class AgencyWorkspaceService(
    private val work: AgencyUnitOfWork,
    private val identity: AgencyIdentity,
    private val repository: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
    private val credentials: AgencyCredentials,
    private val clock: Clock,
    private val team: AgencyTeamAccess,
    private val handover: AgencyMemberHandover,
    private val permissions: AgencyAuthorization,
) : ReadAgencyWorkspaceUseCase,
    ChangeAgencyMemberUseCase {
    private val policy = AgencyMembershipPolicy()

    override fun execute(): AgencyWorkspaceResult =
        work.execute {
            val actor = identity.current()
            if (actor.type != "AGENCY") forbidden()
            val membership = repository.currentMembership(actor.id) ?: forbidden()
            val organization = repository.organization(membership.organizationId) ?: forbidden()
            organization.requireActive()
            AgencyWorkspaceResult(
                organization.id,
                organization.name,
                membership.id,
                membership.administrator &&
                    permissions.allowed(actor, AgencyCapability.MANAGE_MEMBERS),
                membership.administrator && permissions.allowed(actor, AgencyCapability.ASSIGN_CLIENTS),
                repository.roster(organization.id).filter { it.active }.map { member ->
                    val account = accounts.find(member.accountId) ?: missing()
                    member.toResult(account)
                },
            )
        }

    override fun execute(command: ChangeAgencyMemberCommand) {
        work.execute {
            if (command.membershipId.isBlank() ||
                command.action !in setOf("END", "ADMINISTRATOR", "CONSULTANT", "CUSTOMER_CARE")
            ) {
                invalid("Invalid membership change")
            }
            val (actor, organization) = team.manage()
            val roster = repository.roster(organization.id)
            val target = roster.find { it.id == command.membershipId } ?: missing()
            if (command.expectedRole != null &&
                command.expectedRole != target.role.name
            ) {
                conflict("Member role changed", "AGENCY_MEMBERSHIP_CHANGED")
            }
            if (command.action != "ADMINISTRATOR") {
                policy.requireCanEndOrDemote(target, roster.filter { accounts.find(it.accountId)?.active == true })
            }
            if (command.action == "END") handover.requireCompleted(target, clock.instant())
            if (command.action != "END" &&
                accounts.find(target.accountId)?.active != true
            ) {
                conflict("Account is inactive", "AGENCY_ACCOUNT_INACTIVE")
            }
            val updated =
                when (command.action) {
                    "END" -> {
                        target.end(clock.instant())
                    }

                    "ADMINISTRATOR" -> {
                        if (accounts.find(target.accountId)?.active != true) conflict("Account is inactive", "AGENCY_ACCOUNT_INACTIVE")
                        target.changeRole(AgencyMemberRole.ADMINISTRATOR)
                    }

                    else -> {
                        target.changeRole(
                            if (command.action ==
                                "CONSULTANT"
                            ) {
                                AgencyMemberRole.CONSULTANT
                            } else {
                                AgencyMemberRole.CUSTOMER_CARE
                            },
                        )
                    }
                }
            repository.save(updated)
            // Role is an initial preset only. Existing individual grants are never reset by a label change.
            credentials.revoke(target.accountId)
            repository.appendActivity(
                UUID.randomUUID().toString(),
                organization.id,
                actor.id,
                "MEMBER_" + command.action,
                target.id,
                clock.instant(),
            )
        }
    }
}
