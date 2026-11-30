package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.finance.application.command.FinanceActor
import com.diid.stayflow.finance.application.port.outbound.FinanceIdentity
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationFailureKind

class AuthenticationFinanceIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : FinanceIdentity {
    override fun current(): FinanceActor {
        val actor =
            financeContext { identities.execute() }
                ?: throw FinanceOperationException(
                    "FINANCE_UNAUTHENTICATED",
                    FinanceOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return FinanceActor(actor.type, actor.id, actor.accommodationId)
    }
}
