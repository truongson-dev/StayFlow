package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyIdentityContextUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyLoginProfileUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.agency.application.result.AgencyLoginProfileResult
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ReadAgencyLoginProfileService(
    private val profiles: ReadAgencyIdentityContextUseCase,
    private val work: AgencyUnitOfWork,
    private val workspace: AgencyWorkspaceRepository,
) : ReadAgencyLoginProfileUseCase {
    override fun execute(query: ReadAgencyIdentityContextQuery): AgencyLoginProfileResult? =
        work.execute {
            profiles.execute(query)?.let { p ->
                val membership = workspace.currentMembership(p.id)
                val enabled = p.active && membership?.let { workspace.organization(it.organizationId)?.active } == true
                AgencyLoginProfileResult(p.id, p.email, enabled, p.name, p.phone)
            }
        }
}
