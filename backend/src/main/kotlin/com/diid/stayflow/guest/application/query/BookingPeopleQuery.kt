package com.diid.stayflow.guest.application.query

/** The people seated in a reservation of any of [bookingIds]; the tape chart reads a whole window's bookings at once. */
data class BookingPeopleQuery(
    val accommodationId: String,
    val bookingIds: Set<String>,
) {
    constructor(accommodationId: String, bookingId: String) : this(accommodationId, setOf(bookingId))
}
