package com.diid.stayflow.booking.application.command

data class CheckoutReservationCommand(
    val accommodationId: String,
    val reservationId: String,
    val keyReturned: Boolean,
    val applyLateSurcharge: Boolean? = null,
    val confirmEarlyDeparture: Boolean? = null,
    val extras: List<CheckoutChargeLineInput>? = null,
    val reviewNote: String? = null,
    val expectedReviewVersion: Long? = null,
)
