package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.CreateAgencyCommand
import com.diid.stayflow.agency.application.result.AgencyOrganizationResult

interface CreateAgencyUseCase {
    fun execute(input: CreateAgencyCommand): AgencyOrganizationResult
}
