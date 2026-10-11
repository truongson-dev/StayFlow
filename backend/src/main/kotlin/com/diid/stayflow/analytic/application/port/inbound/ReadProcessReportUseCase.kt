package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.result.ProcessReportResult
import java.time.LocalDate

fun interface ReadProcessReportUseCase {
    fun read(
        accommodationId: String,
        processId: String,
        days: Int?,
        fromDate: LocalDate?,
        toDate: LocalDate?,
    ): ProcessReportResult
}
