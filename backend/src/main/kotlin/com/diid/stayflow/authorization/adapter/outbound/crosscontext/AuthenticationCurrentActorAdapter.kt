package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType

class AuthenticationCurrentActorAdapter(
    private val reader: ReadCurrentIdentityUseCase,
) : CurrentActorReader {
    override fun requireCurrent(): AuthorizationActor {
        val identity = reader.execute() ?: throw AuthorizationFailure("AUTHENTICATION_REQUIRED", AuthorizationFailureKind.UNAUTHENTICATED)
        val type =
            AuthorizationActorType.entries.firstOrNull { it.name == identity.type }
                ?: throw AuthorizationFailure("INVALID_ACTOR", AuthorizationFailureKind.UNAUTHENTICATED)
        return AuthorizationActor(type, identity.id, identity.accommodationId)
    }
}
