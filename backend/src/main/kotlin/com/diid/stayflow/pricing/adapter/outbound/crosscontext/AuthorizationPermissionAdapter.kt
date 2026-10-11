package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.result.AuthorizationDecisionResult
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.port.outbound.PricingAuthorization
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.exception.PricingFailureKind

class AuthorizationPermissionAdapter(
    private val authorize: AuthorizeActionUseCase,
) : PricingAuthorization {
    override fun allows(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    ): Boolean = decision(actor, accommodationId, permission).allowed

    override fun require(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision = decision(actor, accommodationId, permission)
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "NOT_FOUND" -> PricingFailureKind.NOT_FOUND
                "UNAUTHENTICATED" -> PricingFailureKind.UNAUTHENTICATED
                else -> PricingFailureKind.FORBIDDEN
            }
        throw PricingFailure(
            decision.actionRequirementCode ?: "PRICING_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }

    private fun decision(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    ): AuthorizationDecisionResult =
        authorize.execute(
            AuthorizeActionQuery(
                AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                permission,
                accommodationId,
                false,
            ),
        )
}
