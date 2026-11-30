package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.GuestBookingReferenceResult

/**
 * System read for Guest retention: the bookings of [accommodationId] booked by one of [bookerGuestIds] or listed in
 * [bookingIds]. No actor, joins the caller's transaction and locks nothing.
 */
fun interface ReadGuestBookingReferencesUseCase {
    fun execute(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReferenceResult>
}
