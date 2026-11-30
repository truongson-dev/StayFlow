package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.StayRevenueFactResult

/**
 * System read for reporting (B38): the room revenue of every sold booking room per stay date, for the bookings touching
 * business dates `[from, to]`. Each booking comes with all of its stay dates, those outside the range included, so the
 * caller can spread booking-wide amounts (discount, VAT) over them. No actor; joins the caller's transaction.
 */
fun interface ReadStayRevenueFactsUseCase {
    fun execute(query: OccupancyFactsQuery): List<StayRevenueFactResult>
}
