package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.communication.application.port.outbound.CommunicationTenantAdministration
import com.diid.stayflow.communication.domain.model.CommunicationActor

class AuthorizationCommunicationAdministrationAdapter(
    private val administrators: AuthorizeTenantAdministrationUseCase,
) : CommunicationTenantAdministration {
    override fun isAdministrator(
        actor: CommunicationActor,
        accommodationId: String,
    ): Boolean =
        administrators
            .execute(
                AuthorizeTenantAdministrationQuery(
                    AuthorizationActorContext(actor.kind.name, actor.id, actor.accommodationId),
                    accommodationId,
                ),
            ).allowed
}
