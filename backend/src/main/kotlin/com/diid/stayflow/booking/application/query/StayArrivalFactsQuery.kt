package com.diid.stayflow.booking.application.query

import java.time.Instant

/** The instants `[from, until)`, at most 367 days long (a year of business dates and the clock change of a day). */
data class StayArrivalFactsQuery(
    val accommodationId: String,
    val from: Instant,
    val until: Instant,
)
