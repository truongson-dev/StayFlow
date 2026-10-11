package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.port.outbound.InventorySubscription
import com.diid.stayflow.inventory.domain.exception.InventoryFailure
import com.diid.stayflow.inventory.domain.exception.InventoryFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionInventoryAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : InventorySubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw InventoryFailure(result.lockCode, InventoryFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }

    override fun requireFeature(
        accommodationId: String,
        permission: String,
    ) {
        val result = subscriptions.execute(accommodationId)
        val codes =
            result.permissionCodes
                ?: throw InventoryFailure(
                    result.lockCode,
                    InventoryFailureKind.FORBIDDEN,
                    "An assigned plan is required",
                    result.lockParams,
                )
        if (permission !in
            codes
        ) {
            throw InventoryFailure("SUBSCRIPTION_FEATURE_UNAVAILABLE", InventoryFailureKind.FORBIDDEN, "Feature is not included")
        }
    }
}
