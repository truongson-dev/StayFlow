package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionAnalyticAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : AnalyticSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw AnalyticFailure(result.lockCode, AnalyticFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }

    override fun includes(
        accommodationId: String,
        permission: String,
    ): Boolean =
        try {
            subscriptions.execute(accommodationId).permissionCodes?.contains(permission) == true
        } catch (_: RuntimeException) {
            throw AnalyticFailure("ANALYTIC_CONTEXT_UNAVAILABLE", AnalyticFailureKind.UNAVAILABLE, "Plan facts are unavailable")
        }
}
