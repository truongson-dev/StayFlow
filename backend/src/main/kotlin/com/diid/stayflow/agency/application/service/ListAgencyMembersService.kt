package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ListAgencyMembersUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ListAgencyMembersService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
) : ListAgencyMembersUseCase {
    override fun execute(organizationId: String) =
        work.execute {
            access.manage(AgencyCapability.READ)
            workspace.organization(organizationId) ?: missing()
            workspace.roster(organizationId).filter { it.active }.map { member ->
                val account = accounts.find(member.accountId) ?: missing()
                member.toResult(account)
            }
        }
}
