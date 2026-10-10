package com.diid.stayflow.property.application.port.outbound

/** Booking's display codes for the bookings and stays that block a PMS mode switch; joins the caller's transaction. */
fun interface PropertyStayReferences {
    fun codes(
        accommodationId: String,
        bookingIds: Collection<String>,
        reservationIds: Collection<String>,
    ): StayCodes
}

/** Display code by booking id and by stay (reservation) id; an unknown id is absent. */
data class StayCodes(
    val bookings: Map<String, String>,
    val stays: Map<String, String>,
)
