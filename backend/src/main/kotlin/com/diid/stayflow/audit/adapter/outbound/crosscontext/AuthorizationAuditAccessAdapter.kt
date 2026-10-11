package com.diid.stayflow.audit.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.port.outbound.AuditAccess
import com.diid.stayflow.audit.application.result.AuditFailure
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery

class AuthorizationAuditAccessAdapter(
    private val identities: ReadCurrentIdentityUseCase,
    private val authorize: AuthorizeActionUseCase,
) : AuditAccess {
    override fun requireRead(accommodationId: String) {
        val actor = identities.execute() ?: throw AuditFailure("AUDIT_UNAUTHENTICATED", 401)
        val result =
            authorize.execute(
                AuthorizeActionQuery(
                    AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                    "audit.event.read",
                    accommodationId,
                ),
            )
        if (!result.allowed) throw AuditFailure(result.actionRequirementCode ?: "AUDIT_FORBIDDEN", 403, result.actionRequirementParams)
    }
}
