package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ListAgencyMemberContextsService(
    private val work: AgencyUnitOfWork,
    private val workspace: AgencyWorkspaceRepository,
    private val members: ReadAgencyMemberContextUseCase,
) : ListAgencyMemberContextsUseCase {
    override fun execute(organizationIds: Set<String>) =
        work.execute {
            organizationIds
                .sorted()
                .flatMap { organizationId ->
                    if (workspace.organization(organizationId)?.active != true) {
                        emptyList()
                    } else {
                        workspace.roster(organizationId).filter { it.active }.mapNotNull { membership ->
                            members
                                .execute(membership.accountId)
                                ?.takeIf { it.active && it.membershipId == membership.id }
                                ?.let { membership.accountId to it }
                        }
                    }
                }.toMap()
        }
}
