package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.result.AgencyMemberContextResult
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ReadAgencyMemberContextService(
    private val work: AgencyUnitOfWork,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
) : ReadAgencyMemberContextUseCase {
    override fun execute(accountId: String): AgencyMemberContextResult? =
        work.execute {
            val membership = workspace.currentMembership(accountId) ?: return@execute null
            val organization = workspace.organization(membership.organizationId) ?: return@execute null
            AgencyMemberContextResult(
                membership.id,
                organization.id,
                membership.administrator,
                organization.active && accounts.find(accountId)?.active == true,
                workspace.assignedAccommodationIds(membership.id),
                workspace.assignedTrialRequestIds(membership.id),
                if (membership.administrator) {
                    workspace
                        .roster(
                            organization.id,
                        ).filter { it.active }
                        .map { it.accountId }
                        .toSet()
                } else {
                    setOf(accountId)
                },
                membership.role.name,
            )
        }
}
