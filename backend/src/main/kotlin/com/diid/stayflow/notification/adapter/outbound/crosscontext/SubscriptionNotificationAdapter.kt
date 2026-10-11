package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionNotificationAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : NotificationSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw NotificationFailure(result.lockCode, NotificationFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }
}
