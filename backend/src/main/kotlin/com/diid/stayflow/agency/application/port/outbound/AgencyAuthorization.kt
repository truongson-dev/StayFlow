package com.diid.stayflow.agency.application.port.outbound

enum class AgencyCapability {
    READ,
    CREATE,
    UPDATE,
    STATUS,
    MANAGE_MEMBERS,
    CLIENT_READ,
    TRIAL_READ,
    ASSIGN_CLIENTS,
}

interface AgencyAuthorization {
    fun require(
        actor: AgencyActor,
        capability: AgencyCapability,
    )

    fun allowed(
        actor: AgencyActor,
        capability: AgencyCapability,
    ): Boolean

    fun initialize(id: String)

    fun requireInitialRole(
        administratorId: String,
        role: String,
    )

    fun initializeMembership(
        administratorId: String,
        accountId: String,
    )
}
