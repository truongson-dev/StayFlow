package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.port.outbound.CommunicationActorContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor

class AuthenticationCommunicationIdentityAdapter(
    private val currentIdentity: ReadCurrentIdentityUseCase,
    private val authenticateAccess: AuthenticateAccessUseCase,
) : CommunicationIdentity {
    override fun current() =
        map(
            currentIdentity.execute()
                ?: throw CommunicationFailure(
                    "COMMUNICATION_UNAUTHENTICATED",
                    CommunicationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                ),
        )

    override fun authenticate(token: String): CommunicationActorInput =
        try {
            map(authenticateAccess.execute(AuthenticateAccessQuery(token)))
        } catch (_: RuntimeException) {
            throw CommunicationFailure(
                "COMMUNICATION_UNAUTHENTICATED",
                CommunicationFailureKind.UNAUTHENTICATED,
                "Authentication is required",
            )
        }

    private fun map(identity: AuthenticatedIdentityResult) = CommunicationActorInput(identity.type, identity.id, identity.accommodationId)
}

class AuthenticationCommunicationContextAdapter(
    private val actors: ReadActorContextUseCase,
) : CommunicationActorContext {
    override fun active(actor: CommunicationActor) =
        actors.execute(ReadActorContextQuery(actor.kind.name, actor.id, actor.accommodationId))?.active == true
}
