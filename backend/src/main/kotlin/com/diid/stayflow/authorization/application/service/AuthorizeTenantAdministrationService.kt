package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.AuthorizeTenantAdministrationQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType

class AuthorizeTenantAdministrationService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
) : AuthorizeTenantAdministrationUseCase {
    override fun execute(query: AuthorizeTenantAdministrationQuery): AuthorizationDecisionResult =
        work.execute transaction@{
            val type =
                AuthorizationActorType.entries.firstOrNull { it.name == query.actor.type }
                    ?: return@transaction AuthorizationDecisionResult(false, "INVALID_ACTOR", "UNAUTHENTICATED")
            try {
                guard.requireTenantAdministration(
                    AuthorizationActor(type, query.actor.id, query.actor.accommodationId),
                    query.accommodationId,
                    query.lock,
                )
                AuthorizationDecisionResult(true)
            } catch (failure: AuthorizationFailure) {
                AuthorizationDecisionResult(false, failure.code, failure.kind.name, failure.params)
            }
        }
}
