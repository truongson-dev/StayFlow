package com.diid.stayflow.booking.adapter.inbound.web.request

import com.diid.stayflow.booking.application.command.CheckoutChargeLineInput
import com.fasterxml.jackson.databind.annotation.JsonDeserialize

@JsonDeserialize(using = CheckoutReservationRequestDeserializer::class)
data class CheckoutReservationRequest(
    val keyReturned: Boolean,
    val applyLateSurcharge: Boolean?,
    val confirmEarlyDeparture: Boolean?,
    val extras: List<CheckoutChargeLineInput>? = null,
    val reviewNote: String? = null,
    val expectedReviewVersion: Long? = null,
)
