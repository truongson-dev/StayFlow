package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BookingAttentionFactResult

/** Current operational arrivals and departures, including booking rows that have not been assigned a room. */
fun interface ReadBookingAttentionFactsUseCase {
    fun execute(accommodationId: String): List<BookingAttentionFactResult>
}
