package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.ChangeAgencyStatusCommand
import com.diid.stayflow.agency.application.result.AgencyOrganizationResult

interface ChangeAgencyStatusUseCase {
    fun execute(input: ChangeAgencyStatusCommand): AgencyOrganizationResult
}
