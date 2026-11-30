package com.diid.stayflow.agency.application.port.outbound

data class AgencyActor(
    val type: String,
    val id: String,
)

interface AgencyIdentity {
    fun current(lock: Boolean = true): AgencyActor
}
