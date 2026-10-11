package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.finance.application.command.FinanceActor
import com.diid.stayflow.finance.application.port.outbound.FinanceAuthorization
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationFinanceAdapter(
    private val authorize: AuthorizeActionUseCase,
) : FinanceAuthorization {
    override fun require(
        actor: FinanceActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision =
            financeContext {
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
                "UNAUTHENTICATED" -> FinanceOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> FinanceOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> FinanceOperationFailureKind.INVALID_INPUT
                else -> FinanceOperationFailureKind.FORBIDDEN
            }
        throw FinanceOperationException(
            decision.actionRequirementCode ?: "FINANCE_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }
}
