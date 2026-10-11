package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.ChangeAgencyStatusCommand
import com.diid.stayflow.agency.application.port.inbound.ChangeAgencyStatusUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyClients
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyInbox
import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import java.time.Clock

class ChangeAgencyStatusService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val accounts: AgencyAccountRepository,
    private val clock: Clock,
    private val credentials: AgencyCredentials,
    private val clients: AgencyClients,
    private val inbox: AgencyInbox,
    private val assignments: AgencyAssignmentRepository,
    private val workspace: AgencyWorkspaceRepository,
    private val mail: AgencyMail,
) : ChangeAgencyStatusUseCase {
    override fun execute(input: ChangeAgencyStatusCommand) =
        work.execute {
            access.manage(AgencyCapability.STATUS)
            if (input.active && input.transferToAgencyId != null) invalid("Reactivation cannot transfer clients")
            if (input.transferToAgencyId == input.id) invalid("Select a different receiving Agency", "AGENCY_SAME_RECEIVER")
            val organizations =
                (listOf(input.id) + listOfNotNull(input.transferToAgencyId)).distinct().sorted().associateWith {
                    workspace.organization(it, true) ?: missing()
                }
            val organization = organizations.getValue(input.id)
            if (!input.active) {
                val count = clients.count(organization.id)
                val target = input.transferToAgencyId?.let { organizations.getValue(it) }
                if (count > 0 &&
                    target == null
                ) {
                    throw AgencyFailure(
                        "AGENCY_TRANSFER_REQUIRED",
                        AgencyFailureKind.CONFLICT,
                        "Select an active Agency to receive all clients before disabling",
                    )
                }
                if (target != null) {
                    if (!target.active) conflict("Receiving Agency must be active", "AGENCY_RECEIVER_INACTIVE")
                    val moved = clients.transfer(organization.id, target.id)
                    assignments.endOrganizationClients(organization.id, clock.instant())
                    if (moved > 0) {
                        inbox.clientsTransferred(
                            target.id,
                            "${organization.id}:CLIENTS_TRANSFERRED:${clock.millis()}",
                            organization.name,
                            moved,
                        )
                    }
                }
            }
            if (input.active &&
                workspace.roster(organization.id).none { it.active && it.administrator && accounts.find(it.accountId)?.active == true }
            ) {
                conflict("Agency needs an active administrator", "AGENCY_LAST_ADMINISTRATOR")
            }
            val updated = organization.changeStatus(input.active, clock.instant())
            workspace.saveOrganization(updated)
            if (!input.active) workspace.roster(organization.id).filter { it.active }.forEach { credentials.revoke(it.accountId) }
            if (organization.active != input.active) announce(updated, workspace.roster(organization.id).filter { it.active })
            updated.toResult()
        }

    /** Admin's act reaches the Agency's own contact and every active member, who lose or regain sign-in together. */
    private fun announce(
        organization: AgencyOrganization,
        members: List<AgencyMembership>,
    ) {
        val people = members.mapNotNull { accounts.find(it.accountId) }.map { AgencyMailContact(it.name, it.email) }
        mail.organizationStatusChanged(
            listOf(AgencyMailContact(organization.name, organization.email)) + people,
            organization.name,
            organization.active,
        )
    }
}
