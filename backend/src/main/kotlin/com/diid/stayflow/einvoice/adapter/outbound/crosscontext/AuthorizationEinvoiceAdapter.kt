package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuthorization
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationEinvoiceAdapter(
    private val authorize: AuthorizeActionUseCase,
) : EinvoiceAuthorization {
    override fun require(
        actor: EinvoiceActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision =
            einvoiceContext {
                authorize.execute(
                    AuthorizeActionQuery(
                        AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                        permission,
                        accommodationId,
                    ),
                )
            }
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> EinvoiceOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> EinvoiceOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> EinvoiceOperationFailureKind.INVALID_INPUT
                else -> EinvoiceOperationFailureKind.FORBIDDEN
            }
        throw EinvoiceOperationException(
            decision.actionRequirementCode ?: "EINVOICE_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }
}
