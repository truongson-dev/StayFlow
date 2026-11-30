package com.diid.stayflow.booking.application.query

import java.time.Instant

/** The stays of one accommodation in house past their check-out at [at]. */
data class OverdueStayFactsQuery(
    val accommodationId: String,
    val at: Instant,
)
