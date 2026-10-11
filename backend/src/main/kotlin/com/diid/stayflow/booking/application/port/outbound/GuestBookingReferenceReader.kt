package com.diid.stayflow.booking.application.port.outbound

import java.time.Instant

/** One row of [GuestBookingReferenceReader]; `noShowAt` is set only while the booking stands as a no-show. */
data class GuestBookingReferenceRow(
    val bookingId: String,
    val bookerGuestId: String,
    val open: Boolean,
    val checkOutAt: Instant,
    val closedAt: Instant?,
    val noShowAt: Instant?,
)

/** Read-only projection of `bookings` for Guest retention, always filtered by accommodation. */
fun interface GuestBookingReferenceReader {
    fun find(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReferenceRow>
}
