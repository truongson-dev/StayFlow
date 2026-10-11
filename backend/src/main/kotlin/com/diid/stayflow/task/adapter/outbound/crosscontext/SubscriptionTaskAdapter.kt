package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskSubscription
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.exception.TaskFailureKind

class SubscriptionTaskAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : TaskSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw TaskFailure(result.lockCode, TaskFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }

    override fun requireFeature(
        accommodationId: String,
        permission: String,
    ) {
        val result = subscriptions.execute(accommodationId)
        val codes =
            result.permissionCodes
                ?: throw TaskFailure(result.lockCode, TaskFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        if (permission !in
            codes
        ) {
            throw TaskFailure("SUBSCRIPTION_FEATURE_UNAVAILABLE", TaskFailureKind.FORBIDDEN, "Feature is not included")
        }
    }

    override fun includes(
        accommodationId: String,
        permission: String,
    ) = subscriptions.execute(accommodationId).permissionCodes?.contains(permission) == true
}
