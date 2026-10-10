package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.ChangeAgencyMemberStatusCommand
import com.diid.stayflow.agency.application.command.UpdateAgencyMemberCommand
import com.diid.stayflow.agency.application.port.inbound.ManageAgencyMemberAccountUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.agency.domain.service.AgencyMembershipPolicy
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

class ManageAgencyMemberAccountService(
    private val work: AgencyUnitOfWork,
    private val team: AgencyTeamAccess,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
    private val credentials: AgencyCredentials,
    private val handover: AgencyMemberHandover,
    private val mail: AgencyMail,
    private val clock: Clock,
) : ManageAgencyMemberAccountUseCase {
    override fun update(command: UpdateAgencyMemberCommand) =
        work.execute {
            val (actor, organization) = team.manage(command.email, command.membershipId)
            val member = workspace.roster(organization.id).find { it.id == command.membershipId && it.active } ?: missing()
            val before = account(member.accountId, command.expectedUpdatedAt)
            val changed = before.updateProfile(command.name, command.email, command.phone, nextTimestamp(before))
            if (accounts.findByEmail(changed.email)?.id?.let { it != before.id } ==
                true
            ) {
                conflict("Email is already in use", "AGENCY_EMAIL_EXISTS")
            }
            if (listOf(changed.name, changed.email, changed.phone) ==
                listOf(before.name, before.email, before.phone)
            ) {
                return@execute member.toResult(before)
            }
            if (changed.email != before.email) {
                credentials.changeEmail(before.id, changed.email)
                credentials.revoke(before.id)
            }
            val result = accounts.save(changed)
            workspace.appendActivity(
                UUID.randomUUID().toString(),
                organization.id,
                actor.id,
                "MEMBER_PROFILE_UPDATED",
                member.id,
                changed.updatedAt,
            )
            member.toResult(result)
        }

    override fun status(command: ChangeAgencyMemberStatusCommand) =
        work.execute {
            val (actor, organization) = team.manage()
            val roster = workspace.roster(organization.id)
            val member = roster.find { it.id == command.membershipId && it.active } ?: missing()
            val before = account(member.accountId, command.expectedUpdatedAt)
            if (before.active == command.active) return@execute member.toResult(before)
            val now = nextTimestamp(before)
            if (!command.active) {
                AgencyMembershipPolicy().requireCanEndOrDemote(member, roster.filter { accounts.find(it.accountId)?.active == true })
                handover.requireCompleted(member, now)
            }
            val result = accounts.save(before.changeStatus(command.active, now))
            credentials.revoke(before.id)
            mail.memberStatusChanged(AgencyMailContact(result.name, result.email), organization.name, command.active)
            workspace.appendActivity(
                UUID.randomUUID().toString(),
                organization.id,
                actor.id,
                if (command.active) "MEMBER_ACTIVATED" else "MEMBER_DEACTIVATED",
                member.id,
                now,
            )
            member.toResult(result)
        }

    private fun account(
        id: String,
        expected: Instant,
    ): AgencyAccount {
        val account = accounts.find(id, true) ?: missing()
        if (account.updatedAt != expected) conflict("Member account changed; reload before editing", "AGENCY_ACCOUNT_CHANGED")
        return account
    }

    private fun nextTimestamp(account: AgencyAccount): Instant =
        maxOf(clock.instant().truncatedTo(ChronoUnit.MICROS), account.updatedAt.plus(1, ChronoUnit.MICROS))
}
