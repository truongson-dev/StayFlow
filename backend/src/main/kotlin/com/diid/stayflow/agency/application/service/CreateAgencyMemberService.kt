package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.CreateAgencyMemberCommand
import com.diid.stayflow.agency.application.port.inbound.CreateAgencyMemberUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.model.AgencyMemberRole
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

class CreateAgencyMemberService(
    private val work: AgencyUnitOfWork,
    private val team: AgencyTeamAccess,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
    private val credentials: AgencyCredentials,
    private val authorization: AgencyAuthorization,
    private val mail: AgencyMail,
    private val clock: Clock,
) : CreateAgencyMemberUseCase {
    override fun execute(command: CreateAgencyMemberCommand) =
        work.execute {
            val (actor, organization) = team.manage(email = command.email)
            val role = AgencyMemberRole.entries.find { it.name == command.role } ?: invalid("Invalid member role")
            authorization.requireInitialRole(actor.id, role.name)
            val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
            val account = AgencyAccount.register(UUID.randomUUID().toString(), command.email, command.name, command.phone, now)
            // An existing Agency account is never attached, moved, reactivated or reset through account creation.
            if (accounts.findByEmail(account.email) != null) conflict("Email is already in use", "AGENCY_EMAIL_EXISTS")
            accounts.create(account)
            val usesExistingLogin = credentials.create(account.id, account.email, command.password)
            val membership =
                AgencyMembership(
                    UUID.randomUUID().toString(),
                    organization.id,
                    account.id,
                    role == AgencyMemberRole.ADMINISTRATOR,
                    now,
                    role = role,
                )
            workspace.join(membership)
            authorization.initializeMembership(actor.id, account.id)
            workspace.appendActivity(UUID.randomUUID().toString(), organization.id, actor.id, "MEMBER_CREATED", membership.id, now)
            mail.accountCreated(AgencyMailContact(account.name, account.email), organization.name, role, usesExistingLogin)
            membership.toResult(account).copy(usesExistingLogin = usesExistingLogin)
        }
}
