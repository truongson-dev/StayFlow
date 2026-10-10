package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.guest.application.port.outbound.GuestSubscription
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionGuestAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : GuestSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw GuestOperationException(
                result.lockCode,
                GuestOperationFailureKind.FORBIDDEN,
                "An assigned plan is required",
                result.lockParams,
            )
        }
    }
}
