package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyOrganizationResult
import com.diid.stayflow.agency.application.result.AgencyPage

interface ListAgenciesUseCase {
    fun execute(
        page: Int,
        size: Int,
    ): AgencyPage<AgencyOrganizationResult>
}
