package com.diid.stayflow.property.application.port.inbound

interface CountAgencyClientsUseCase {
    fun execute(agencyId: String): Long
}
