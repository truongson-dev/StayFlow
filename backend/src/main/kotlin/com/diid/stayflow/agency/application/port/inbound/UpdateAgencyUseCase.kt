package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.UpdateAgencyCommand
import com.diid.stayflow.agency.application.result.AgencyOrganizationResult

interface UpdateAgencyUseCase {
    fun execute(input: UpdateAgencyCommand): AgencyOrganizationResult
}
