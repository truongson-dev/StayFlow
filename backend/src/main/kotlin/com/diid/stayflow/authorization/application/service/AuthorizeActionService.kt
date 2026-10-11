package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType

class AuthorizeActionService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
) : AuthorizeActionUseCase {
    override fun execute(query: AuthorizeActionQuery): AuthorizationDecisionResult =
        work.execute transaction@{
            val type =
                AuthorizationActorType.entries.firstOrNull { it.name == query.actor.type }
                    ?: return@transaction AuthorizationDecisionResult(false, "INVALID_ACTOR", "UNAUTHENTICATED")
            try {
                guard.requireAction(
                    AuthorizationActor(type, query.actor.id, query.actor.accommodationId),
                    query.permissionCode,
                    query.accommodationId,
                    query.lock,
                )
                AuthorizationDecisionResult(true)
            } catch (failure: AuthorizationFailure) {
                AuthorizationDecisionResult(false, failure.code, failure.kind.name, failure.params)
            }
        }
}
