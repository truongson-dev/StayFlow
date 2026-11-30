package com.diid.stayflow.support.adapter.outbound.crosscontext
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.model.TicketSenderType

class AuthorizationSupportAdapter(
    private val authorize: AuthorizeAdminActionUseCase,
) : SupportAuthorization {
    override fun require(
        actor: SupportActor,
        capability: SupportCapability,
    ) {
        if (actor.sender.type !in setOf(TicketSenderType.ADMIN, TicketSenderType.AGENCY)) return
        val result =
            authorize.execute(
                AuthorizeAdminActionQuery(
                    AuthorizationActorContext(actor.sender.type.name, actor.sender.id, null),
                    capability.permission,
                    true,
                ),
            )
        if (!result.allowed) forbidden()
    }
}
