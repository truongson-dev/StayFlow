package com.diid.stayflow.agency.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.outbound.AgencyActor
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeAdminAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeAgencyMembershipAccessUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.authorization.application.query.InitializeAdminAccessQuery
import com.diid.stayflow.authorization.application.result.InitialAgencyMembershipAccessException

class AuthorizationAgencyAdapter(
    private val authorize: AuthorizeAdminActionUseCase,
    private val initialize: InitializeAdminAccessUseCase,
    private val membership: InitializeAgencyMembershipAccessUseCase,
) : AgencyAuthorization {
    override fun require(
        actor: AgencyActor,
        capability: AgencyCapability,
    ) {
        if (!allowed(actor, capability)) forbidden()
    }

    override fun allowed(
        actor: AgencyActor,
        capability: AgencyCapability,
    ): Boolean =
        authorize
            .execute(
                AuthorizeAdminActionQuery(
                    AuthorizationActorContext(actor.type, actor.id, null),
                    when (capability) {
                        AgencyCapability.MANAGE_MEMBERS -> "admin.access.update"
                        AgencyCapability.CLIENT_READ -> "admin.client.read"
                        AgencyCapability.TRIAL_READ -> "admin.trial.read"
                        AgencyCapability.ASSIGN_CLIENTS -> "admin.client.assign"
                        else -> "admin.agency." + capability.name.lowercase()
                    },
                ),
            ).allowed

    override fun requireInitialRole(
        administratorId: String,
        role: String,
    ) = membershipChange { membership.requirePreset(administratorId, role) }

    override fun initializeMembership(
        administratorId: String,
        accountId: String,
    ) = membershipChange { membership.execute(administratorId, accountId) }

    private fun membershipChange(action: () -> Unit) {
        try {
            action()
        } catch (failure: InitialAgencyMembershipAccessException) {
            if (failure.kind == "FORBIDDEN" || failure.kind == "UNAUTHENTICATED") forbidden()
            conflict("Agency role permissions changed; choose an available role", "AGENCY_ROLE_UNAVAILABLE")
        }
    }

    override fun initialize(id: String) = initialize.execute(InitializeAdminAccessQuery("AGENCY", id))
}
