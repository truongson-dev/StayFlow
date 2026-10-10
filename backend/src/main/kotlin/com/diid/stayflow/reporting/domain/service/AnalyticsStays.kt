package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.ANALYTICS_MIN_BOOKINGS
import com.diid.stayflow.reporting.domain.model.StayArrivalFact

/**
 * Which arrivals the analytics count, for every tab. An arrival belongs to the business date (in the accommodation's time
 * zone) of its scheduled check-in, a desk stay without a booking to its actual one, whatever happens to it later.
 * - a *stay* is an arrival that happened: `CHECKED_IN` or `CHECKED_OUT`;
 * - a *decided* booking is a stay, a `CANCELLED` booking or a `NO_SHOW`; a booking still `CONFIRMED` has not decided yet
 *   and is in no figure, a hold never is read at all.
 */
object AnalyticsStays {
    private val STAYED = setOf("CHECKED_IN", "CHECKED_OUT")
    private val CLOSED_UNUSED = setOf("CANCELLED", "NO_SHOW")

    fun stayed(arrivals: List<StayArrivalFact>) = arrivals.filter { it.status in STAYED }

    fun decided(arrivals: List<StayArrivalFact>) = arrivals.filter { it.status in STAYED || it.status in CLOSED_UNUSED }

    fun notUsed(arrivals: List<StayArrivalFact>) = arrivals.filter { it.status in CLOSED_UNUSED }

    /** A period with fewer decided bookings than [ANALYTICS_MIN_BOOKINGS] says too little to chart. */
    fun enough(arrivals: List<StayArrivalFact>) = decided(arrivals).size >= ANALYTICS_MIN_BOOKINGS
}
