package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingStayObservation
import java.time.Instant

/** Read-only projection of `bookings` for reporting, always filtered by accommodation. */
fun interface BookingFactsReader {
    fun find(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingFactRecord>

    /** Admission facts are separate from the original commercial Booking dates. */
    fun admissions(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, List<BookingStayObservation>> = emptyMap()

    /**
     * The bookings of the accommodation whose scheduled check-in falls in `[from, until)` and that are no longer a
     * hold (confirmed, in house, departed, cancelled or no-show), in check-in order.
     */
    fun arriving(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<BookingFactRecord> = emptyList()
}

data class BookingFactRecord(
    val id: String,
    val code: String,
    val status: String,
    val source: String,
    val bookerGuestId: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val createdAt: Instant,
    /** The most business dates a DAY or OVERNIGHT room of the booking was priced on (contract 02 §2); 0 for none. */
    val pricedNights: Int = 0,
)
