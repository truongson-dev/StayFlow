package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingActor
import com.diid.stayflow.reporting.application.port.outbound.ReportingAuthorization
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationReportingAdapter(
    private val authorize: AuthorizeActionUseCase,
) : ReportingAuthorization {
    private fun decision(
        actor: ReportingActor,
        accommodationId: String,
        permission: String,
    ) = reportingContext {
        authorize.execute(
            AuthorizeActionQuery(
                AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                permission,
                accommodationId,
            ),
        )
    }

    override fun require(
        actor: ReportingActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision = decision(actor, accommodationId, permission)
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> ReportingOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> ReportingOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> ReportingOperationFailureKind.INVALID_INPUT
                else -> ReportingOperationFailureKind.FORBIDDEN
            }
        throw ReportingOperationException(
            decision.actionRequirementCode ?: "REPORTING_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }

    override fun allows(
        actor: ReportingActor,
        accommodationId: String,
        permission: String,
    ): Boolean = decision(actor, accommodationId, permission).allowed
}
