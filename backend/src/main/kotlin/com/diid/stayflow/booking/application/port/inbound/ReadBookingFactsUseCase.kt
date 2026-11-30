package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.result.BookingFactResult

/**
 * System read for reporting: original commercial provenance and accepted admitted-room nights for at most
 * 500 bookings in one accommodation; unknown or foreign ids are absent. No actor; joins the caller's transaction.
 */
fun interface ReadBookingFactsUseCase {
    fun execute(query: BookingFactsQuery): List<BookingFactResult>
}
