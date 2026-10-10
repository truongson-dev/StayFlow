package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingSubscription
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase

class SubscriptionBookingAdapter(
    private val subscriptions: ReadPropertyEntitlementsUseCase,
) : BookingSubscription {
    override fun requireAssigned(accommodationId: String) {
        val result = subscriptions.execute(accommodationId)
        if (result.permissionCodes == null) {
            throw BookingOperationException(
                result.lockCode,
                BookingOperationFailureKind.FORBIDDEN,
                "An assigned plan is required",
                result.lockParams,
            )
        }
    }
}
