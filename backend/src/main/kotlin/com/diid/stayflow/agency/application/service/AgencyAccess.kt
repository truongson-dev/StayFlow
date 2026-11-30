package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class AgencyAccess(
    private val identity: AgencyIdentity,
    private val permissions: AgencyAuthorization,
    private val workspace: AgencyWorkspaceRepository,
) {
    fun manage(capability: AgencyCapability = AgencyCapability.READ) {
        val actor = identity.current()
        if (actor.type !=
            "ADMIN"
        ) {
            forbidden()
        }
        permissions.require(actor, capability)
    }

    fun initialize(id: String) = permissions.initialize(id)

    fun organization(id: String) {
        val actor = identity.current()
        if (actor.type == "ADMIN") {
            permissions.require(actor, AgencyCapability.READ)
            return
        }
        val membership = workspace.currentMembership(actor.id)
        if (actor.type != "AGENCY" || membership?.organizationId != id || workspace.organization(id)?.active != true) forbidden()
    }
}
