package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.authorization.application.service.mapper.result
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType

class AuthorizeAdminActionService(
    private val flow: AdminAccessWorkflow,
) : AuthorizeAdminActionUseCase {
    override fun execute(query: AuthorizeAdminActionQuery): AuthorizationDecisionResult =
        flow.work.execute {
            try {
                val type =
                    AdminActorType.entries.firstOrNull { it.name == query.actor.type }
                        ?: throw AuthorizationFailure("INVALID_ACTOR", AuthorizationFailureKind.UNAUTHENTICATED)
                if (query.actor.accommodationId != null) throw AuthorizationFailure("INVALID_ACTOR")
                val actor = flow.actor(AdminActor(type, query.actor.id), query.lock)
                flow.policy.require(actor, query.permissionCode, flow.repository.catalog())
                AuthorizationDecisionResult(true)
            } catch (e: AuthorizationFailure) {
                AuthorizationDecisionResult(false, e.code, e.kind.name, e.params)
            }
        }
}
