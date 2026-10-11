package com.diid.stayflow.guest.application.query

/** At most 500 booking ids and 500 reservation ids of one accommodation. */
data class StayGuestFactsQuery(
    val accommodationId: String,
    val bookingIds: Set<String>,
    val reservationIds: Set<String>,
)
