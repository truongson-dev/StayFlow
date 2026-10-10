package com.diid.stayflow.authorization.application.service.mapper

import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType

internal fun AuthorizationActorContext.toDomainActor(): AuthorizationActor {
    val kind =
        AuthorizationActorType.entries.firstOrNull { it.name == type }
            ?: throw AuthorizationFailure("INVALID_ACTOR", AuthorizationFailureKind.UNAUTHENTICATED)
    return AuthorizationActor(kind, id, accommodationId)
}
