package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.application.result.ProcessReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportSnapshot
import com.diid.stayflow.analytic.application.result.ProcessReportStandard
import java.time.Instant

fun interface ProcessReportSource {
    fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): List<ProcessReportRow>

    /**
     * Null means the source offers no statistics at all (it is disabled, or the hotel has no time zone to scope them),
     * which is not a successful empty period. A source that is configured but cannot be reached throws an
     * unavailable [com.diid.stayflow.analytic.domain.exception.AnalyticFailure], so a reader never takes an outage for
     * "no data yet".
     */
    fun snapshot(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): ProcessReportSnapshot? = ProcessReportSnapshot(read(accommodationId, processId, processVersion, from, until))

    /** The time standards alone, for readers that need no statistics; null when the source is disabled or unavailable. */
    fun standards(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): List<ProcessReportStandard>? = snapshot(accommodationId, processId, processVersion, from, until)?.standards
}
