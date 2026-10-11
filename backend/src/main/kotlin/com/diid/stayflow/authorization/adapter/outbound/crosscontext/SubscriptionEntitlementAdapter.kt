package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementSnapshot
import com.diid.stayflow.authorization.application.port.outbound.PropertySubscriptionLock
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionEntitlementAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : PropertyEntitlementReader {
    override fun snapshot(
        accommodationId: String,
        ownerId: String,
    ): PropertyEntitlementSnapshot {
        val result = subscriptions.execute(accommodationId)
        if (result.ownerId != ownerId) return PropertyEntitlementSnapshot(emptySet(), null)
        return PropertyEntitlementSnapshot(
            result.permissionCodes,
            if (result.permissionCodes == null) PropertySubscriptionLock(result.lockCode, result.lockParams) else null,
        )
    }

    override fun permissionCodes(
        accommodationId: String,
        ownerId: String,
    ): Set<String>? {
        val result = subscriptions.execute(accommodationId)
        return if (result.ownerId == ownerId) {
            result.permissionCodes
        } else {
            emptySet()
        }
    }

    override fun lock(
        accommodationId: String,
        ownerId: String,
    ): PropertySubscriptionLock =
        subscriptions
            .execute(accommodationId)
            .takeIf { it.ownerId == ownerId }
            ?.let { PropertySubscriptionLock(it.lockCode, it.lockParams) }
            ?: PropertySubscriptionLock("SUBSCRIPTION_REQUIRED")
}
