package com.diid.stayflow.agency.application.port.outbound

interface AgencyClients {
    fun count(agencyId: String): Long

    fun transfer(
        sourceId: String,
        targetId: String,
    ): Long
}
