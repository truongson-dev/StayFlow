package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.StayArrivalFactsQuery
import com.diid.stayflow.booking.application.result.StayArrivalFactResult

/**
 * System read for reporting: every arrival of a period, the bookings whose scheduled check-in is in it (any status but a
 * hold) and the stays a desk checked in without a booking on their actual check-in, in a span of at most 367 days.
 * One row per booking or desk stay, never per room. No actor; joins the caller's transaction.
 */
fun interface ReadStayArrivalFactsUseCase {
    fun execute(query: StayArrivalFactsQuery): List<StayArrivalFactResult>
}
