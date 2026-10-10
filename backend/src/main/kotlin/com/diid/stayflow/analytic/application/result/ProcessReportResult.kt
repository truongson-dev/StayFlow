package com.diid.stayflow.analytic.application.result

import java.time.Instant

data class ProcessReportBin(
    val lowerBoundSeconds: Double,
    val upperBoundSeconds: Double?,
    val count: Long,
)

data class ProcessReportRow(
    val elementId: String,
    val completedVisits: Long,
    val medianSeconds: Double?,
    val p95Seconds: Double?,
    val meanSeconds: Double,
    val sampleCount: Long,
    val durationBins: List<ProcessReportBin>,
    val metricType: String = "PROCESSING",
)

data class ProcessDailyReportRow(
    val statDate: String,
    val elementId: String,
    val metricType: String,
    val sampleCount: Long,
    val totalDurationMs: Long,
    val durationBins: List<ProcessReportBin>,
    /** Runs graded into each warning band when they finished; empty while the step had no standard. */
    val bandCounts: List<Int> = emptyList(),
)

/** Whole cases completed on one hotel day; the total duration is the sum of their start-to-end times. */
data class ProcessCaseDailyRow(
    val statDate: String,
    val sampleCount: Long,
    val totalDurationMs: Long,
)

/** Time standard DiFlow holds for one step; null reference stays unknown, never zero. */
data class ProcessReportStandard(
    val elementId: String,
    val metricType: String,
    val selectedKind: String?,
    val referenceSeconds: Double?,
    val manualSeconds: Double?,
    val bestSeconds: Double?,
    val recentSeconds: Double?,
    val warningBands: List<Int>,
)

data class ProcessReportSnapshot(
    val rows: List<ProcessReportRow>,
    val dailyRows: List<ProcessDailyReportRow> = emptyList(),
    val caseDaily: List<ProcessCaseDailyRow> = emptyList(),
    val active: List<ProcessReportActive> = emptyList(),
    val standards: List<ProcessReportStandard> = emptyList(),
)

data class ProcessReportActive(
    val caseId: String,
    val instanceId: String,
    val elementId: String,
    val metricType: String,
    val elapsedSeconds: Double,
    val historicalMeanSeconds: Double?,
    val percentOfHistoricalMean: Double?,
    val thresholdSeconds: Double?,
    val slow: Boolean?,
)

data class ProcessReportResult(
    val processVersion: Int,
    val from: Instant,
    val until: Instant,
    val rows: List<ProcessReportRow>,
    /** SLA evidence is not collected by this report. Null keeps that absence distinct from a negative result. */
    val slaAvailable: Boolean? = null,
    val available: Boolean = true,
    val dailyRows: List<ProcessDailyReportRow> = emptyList(),
    val caseDaily: List<ProcessCaseDailyRow> = emptyList(),
    /** Last hotel day of the window, so the day series needs no time-zone guess in the client. */
    val endDate: String? = null,
    val active: List<ProcessReportActive> = emptyList(),
    val standards: List<ProcessReportStandard> = emptyList(),
)
