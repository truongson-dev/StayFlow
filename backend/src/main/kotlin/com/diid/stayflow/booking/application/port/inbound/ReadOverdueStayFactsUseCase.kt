package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.OverdueStayFactsQuery
import com.diid.stayflow.booking.application.result.OverdueStayFactResult

/**
 * System read for the night audit of a closed business day (R6-web-05): the booking rows in house at the query's
 * instant whose booking check-out had already passed, read from the rows' own check-in/out instants. No actor; joins
 * the caller's transaction.
 */
fun interface ReadOverdueStayFactsUseCase {
    fun execute(query: OverdueStayFactsQuery): List<OverdueStayFactResult>
}
