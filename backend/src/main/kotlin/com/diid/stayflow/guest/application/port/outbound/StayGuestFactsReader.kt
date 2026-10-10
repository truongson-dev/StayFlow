package com.diid.stayflow.guest.application.port.outbound

import com.diid.stayflow.guest.application.result.StayGuestFactResult

/** Read-only projection of `guest_common` for reporting: it never joins the sensitive data. */
interface StayGuestFactsReader {
    fun byBookings(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<StayGuestFactResult>

    fun byReservations(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<StayGuestFactResult>
}
