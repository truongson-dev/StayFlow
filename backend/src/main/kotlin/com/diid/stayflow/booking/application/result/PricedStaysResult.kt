package com.diid.stayflow.booking.application.result

/** The accommodation's priced stays still in house and its bookings not yet checked in. */
data class PricedStaysResult(
    val inHouse: List<PricedInHouseStayResult>,
    val awaitingArrival: List<AwaitingArrivalBookingResult>,
)

/** A booking's or walk-in's stay in house; [bookingId] is null for a walk-in. */
data class PricedInHouseStayResult(
    val reservationId: String,
    val roomId: String,
    val bookingId: String?,
)

data class AwaitingArrivalBookingResult(
    val bookingId: String,
    val code: String,
)

/** Display codes by id; an id the accommodation does not have is absent. */
data class StayReferencesResult(
    val bookingCodes: Map<String, String>,
    val stayCodes: Map<String, String>,
)
