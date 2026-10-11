package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery

class AuthorizationAnalyticAdapter(
    private val authorize: AuthorizeActionUseCase,
) : AnalyticAuthorization {
    override fun require(
        actor: AnalyticActor,
        accommodationId: String,
        permission: String,
    ) {
        val result =
            authorize.execute(
                AuthorizeActionQuery(AuthorizationActorContext(actor.type, actor.id, actor.accommodationId), permission, accommodationId),
            )
        if (!result.allowed) {
            throw AnalyticFailure(
                result.actionRequirementCode ?: "ANALYTIC_ACCESS_DENIED",
                kind(result.failureKind),
                "Operation is not permitted",
                result.actionRequirementParams,
            )
        }
    }

    private fun kind(code: String?) =
        when (code) {
            "UNAUTHENTICATED" -> AnalyticFailureKind.UNAUTHENTICATED
            "NOT_FOUND" -> AnalyticFailureKind.NOT_FOUND
            "INVALID_INPUT" -> AnalyticFailureKind.INVALID_INPUT
            "CONFLICT" -> AnalyticFailureKind.CONFLICT
            "UNAVAILABLE" -> AnalyticFailureKind.UNAVAILABLE
            else -> AnalyticFailureKind.FORBIDDEN
        }
}
