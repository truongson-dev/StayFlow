package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.communication.application.port.outbound.CommunicationCapabilities
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor

class AuthorizationCommunicationAdapter(
    private val authorize: AuthorizeActionUseCase,
) : CommunicationCapabilities {
    override fun require(
        actor: CommunicationActor,
        accommodationId: String,
        capability: String,
        lock: Boolean,
    ) {
        val decision =
            authorize.execute(
                AuthorizeActionQuery(
                    AuthorizationActorContext(actor.kind.name, actor.id, actor.accommodationId),
                    capability,
                    accommodationId,
                    lock,
                ),
            )
        if (!decision.allowed) {
            val kind =
                runCatching {
                    CommunicationFailureKind.valueOf(decision.failureKind ?: "FORBIDDEN")
                }.getOrDefault(CommunicationFailureKind.FORBIDDEN)
            throw CommunicationFailure(
                decision.code ?: "COMMUNICATION_${kind.name}",
                kind,
                "Operation is not permitted",
                decision.params,
            )
        }
    }
}
