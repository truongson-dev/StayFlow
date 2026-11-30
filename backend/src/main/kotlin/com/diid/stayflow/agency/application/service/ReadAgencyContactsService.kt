package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.agency.application.result.AgencyContactResult
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

/** Internal lookup without a caller check: contexts use it to reach Agencies by mail, never to show the list to users. */
class ReadAgencyContactsService(
    private val accounts: AgencyWorkspaceRepository,
    private val work: AgencyUnitOfWork,
) : ReadAgencyContactsUseCase {
    override fun execute(query: ReadAgencyContactsQuery): List<AgencyContactResult> =
        work.execute {
            val selected = query.ids?.let { ids -> ids.mapNotNull { accounts.organization(it) } } ?: accounts.activeOrganizations()
            selected.filter { it.active }.map { AgencyContactResult(it.id, it.name, it.email, it.phone) }
        }
}
