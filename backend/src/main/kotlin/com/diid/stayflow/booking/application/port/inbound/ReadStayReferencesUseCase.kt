package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.StayReferencesResult

/**
 * System read for property's PMS mode switch: the codes people know [bookingIds] and [reservationIds] by, so the owner
 * can tell the items that block the switch. No actor; joins the caller's transaction and locks nothing.
 */
fun interface ReadStayReferencesUseCase {
    fun execute(
        accommodationId: String,
        bookingIds: Collection<String>,
        reservationIds: Collection<String>,
    ): StayReferencesResult
}
