package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.port.outbound.PricingIdentity
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.exception.PricingFailureKind

class AuthenticationIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : PricingIdentity {
    override fun current(): PricingActor {
        val identity =
            identities.execute()
                ?: throw PricingFailure("PRICING_UNAUTHENTICATED", PricingFailureKind.UNAUTHENTICATED, "Authentication required")
        return PricingActor(identity.type, identity.id, identity.accommodationId)
    }
}
