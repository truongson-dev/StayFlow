package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.billing.application.command.BillingActor
import com.diid.stayflow.billing.application.port.outbound.BillingAuthorization
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationBillingAdapter(
    private val authorize: AuthorizeActionUseCase,
) : BillingAuthorization {
    override fun require(
        actor: BillingActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision = decide(actor, accommodationId, permission)
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> BillingOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> BillingOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> BillingOperationFailureKind.INVALID_INPUT
                else -> BillingOperationFailureKind.FORBIDDEN
            }
        throw BillingOperationException(
            decision.actionRequirementCode ?: "BILLING_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }

    override fun allows(
        actor: BillingActor,
        accommodationId: String,
        permission: String,
    ) = decide(actor, accommodationId, permission).allowed

    private fun decide(
        actor: BillingActor,
        accommodationId: String,
        permission: String,
    ) = billingContext {
        authorize.execute(
            AuthorizeActionQuery(
                AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                permission,
                accommodationId,
            ),
        )
    }
}
