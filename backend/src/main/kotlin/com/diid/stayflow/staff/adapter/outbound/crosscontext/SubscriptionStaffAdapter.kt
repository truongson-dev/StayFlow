package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.staff.application.port.outbound.StaffSubscription
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionStaffAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : StaffSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw StaffFailure(result.lockCode, StaffFailureKind.FORBIDDEN, "An assigned plan is required", result.lockParams)
        }
    }
}
