package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportSubscription
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind

class SubscriptionSupportAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : SupportSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw SupportFailure(result.lockCode, SupportFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }
}
