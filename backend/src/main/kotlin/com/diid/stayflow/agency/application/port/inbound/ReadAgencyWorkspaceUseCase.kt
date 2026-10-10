package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.result.AgencyWorkspaceResult

interface ReadAgencyWorkspaceUseCase {
    fun execute(): AgencyWorkspaceResult
}
