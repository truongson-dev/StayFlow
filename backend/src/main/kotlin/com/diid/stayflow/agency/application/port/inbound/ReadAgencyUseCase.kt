package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyOrganizationResult

interface ReadAgencyUseCase {
    fun execute(id: String): AgencyOrganizationResult
}
