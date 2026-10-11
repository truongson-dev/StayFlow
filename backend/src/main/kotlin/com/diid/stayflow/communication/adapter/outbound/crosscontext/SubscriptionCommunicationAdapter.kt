package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionCommunicationAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : CommunicationSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw CommunicationFailure(
                result.lockCode,
                CommunicationFailureKind.FORBIDDEN,
                "An assigned plan is required",
                result.lockParams,
            )
        }
    }

    override fun requireFeature(
        accommodationId: String,
        permission: String,
    ) {
        val result = subscriptions.execute(accommodationId)
        val codes =
            result.permissionCodes
                ?: throw CommunicationFailure(
                    result.lockCode,
                    CommunicationFailureKind.FORBIDDEN,
                    "An assigned plan is required",
                    result.lockParams,
                )
        if (permission !in codes) {
            throw CommunicationFailure("SUBSCRIPTION_FEATURE_UNAVAILABLE", CommunicationFailureKind.FORBIDDEN, "Feature is not included")
        }
    }
}
