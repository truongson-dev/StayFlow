package com.diid.stayflow.authentication.application.port.inbound

interface RevokeAgencySessionsUseCase {
    fun execute(agencyId: String)
}
