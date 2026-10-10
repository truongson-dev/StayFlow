package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase

class AuthenticationAnalyticIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : AnalyticIdentity {
    override fun current(): AnalyticActor {
        val identity =
            identities.execute()
                ?: throw AnalyticFailure("ANALYTIC_UNAUTHENTICATED", AnalyticFailureKind.UNAUTHENTICATED, "Authentication is required")
        return AnalyticActor(identity.type, identity.id, identity.accommodationId)
    }
}
