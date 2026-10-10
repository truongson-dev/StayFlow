package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

/** Internal name lookup; no caller check because it exposes nothing beyond the Agency display name. */
class ReadAgencyDirectoryService(
    private val accounts: AgencyWorkspaceRepository,
    private val work: AgencyUnitOfWork,
) : ReadAgencyDirectoryUseCase {
    override fun list(
        offset: Int,
        limit: Int,
    ) = work.execute {
        require(offset >= 0 && limit in 1..101)
        accounts.organizations(offset, limit)
    }

    override fun execute(ids: Set<String>): Map<String, String> =
        work.execute { ids.mapNotNull { id -> accounts.organization(id)?.let { id to it.name } }.toMap() }
}
