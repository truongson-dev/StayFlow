package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutStage

class CheckoutStagePolicy {
    fun stage(
        status: BookingRoomStatus,
        started: Boolean,
        inspectionPending: Boolean,
        chargesRecorded: Boolean,
        paymentRequired: Boolean,
    ): CheckoutStage? =
        when {
            status != BookingRoomStatus.IN_HOUSE || !started -> null
            inspectionPending -> CheckoutStage.AWAITING_INSPECTION
            chargesRecorded && paymentRequired -> CheckoutStage.AWAITING_PAYMENT
            else -> CheckoutStage.IN_PROGRESS
        }
}
