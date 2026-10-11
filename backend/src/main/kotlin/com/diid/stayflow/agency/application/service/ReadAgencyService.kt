package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ReadAgencyService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val accounts: AgencyWorkspaceRepository,
) : ReadAgencyUseCase {
    override fun execute(id: String) =
        work.execute {
            access.organization(id)
            (accounts.organization(id) ?: missing()).toResult()
        }
}
