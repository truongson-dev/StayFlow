package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.exception.PricingFailureKind

/** A season may target any room type of its own accommodation, active or not. */
class SeasonRoomTypes(
    private val properties: PricingProperties,
) {
    fun require(
        accommodationId: String,
        roomTypeId: String?,
    ) {
        if (roomTypeId == null || properties.roomTypes(accommodationId).any { it.id == roomTypeId }) return
        throw PricingFailure(
            "PRICING_NOT_FOUND",
            PricingFailureKind.NOT_FOUND,
            "Room type was not found",
            mapOf("field" to "roomTypeId"),
        )
    }
}
