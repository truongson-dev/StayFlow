package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.billing.application.command.BillingActor
import com.diid.stayflow.billing.application.port.outbound.BillingIdentity
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind

class AuthenticationBillingIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : BillingIdentity {
    override fun current(): BillingActor {
        val actor =
            billingContext { identities.execute() }
                ?: throw BillingOperationException(
                    "BILLING_UNAUTHENTICATED",
                    BillingOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return BillingActor(actor.type, actor.id, actor.accommodationId)
    }
}
