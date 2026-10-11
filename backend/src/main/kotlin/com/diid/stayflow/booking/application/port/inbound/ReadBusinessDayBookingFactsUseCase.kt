package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BusinessDayBookingFactsResult
import java.time.Instant

/** Scoped system projection for accounting close; does not cancel holds or mark no-shows. */
fun interface ReadBusinessDayBookingFactsUseCase {
    fun execute(
        accommodationId: String,
        cutoff: Instant,
    ): BusinessDayBookingFactsResult
}
