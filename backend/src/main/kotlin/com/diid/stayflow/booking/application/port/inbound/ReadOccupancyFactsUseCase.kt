package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.OccupancyFactResult

/**
 * System read for reporting: one row per business date of `[from, to]`, following contract 08 §1 (see
 * `OccupancyCalculator` for each column). No actor; reporting authorizes its own caller. Joins the caller's transaction.
 */
fun interface ReadOccupancyFactsUseCase {
    fun execute(query: OccupancyFactsQuery): List<OccupancyFactResult>
}
