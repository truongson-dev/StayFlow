package com.diid.stayflow.booking.application.query

/** At most 500 booking ids of one accommodation. */
data class BookingFactsQuery(
    val accommodationId: String,
    val bookingIds: Set<String>,
)
