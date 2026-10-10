package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.OverdueStayFactsQuery
import com.diid.stayflow.booking.application.result.ReservationHistoryCoverageResult

/** System read of historical admitted-room/deadline coverage at the requested cutoff. */
fun interface ReadReservationHistoryCoverageUseCase {
    fun execute(query: OverdueStayFactsQuery): ReservationHistoryCoverageResult
}
