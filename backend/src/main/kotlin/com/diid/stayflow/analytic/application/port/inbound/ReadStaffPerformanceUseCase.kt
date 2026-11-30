package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.result.StaffPerformanceResult
import java.time.LocalDate

fun interface ReadStaffPerformanceUseCase {
    /** The last [days] days, or the hotel days [fromDate] to [toDate]; the dates win. */
    fun read(
        accommodationId: String,
        days: Int?,
        fromDate: LocalDate?,
        toDate: LocalDate?,
    ): StaffPerformanceResult
}
