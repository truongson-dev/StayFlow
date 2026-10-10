package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class ProcessReportBinResponse(
    val lowerBoundSeconds: Double,
    val upperBoundSeconds: Double?,
    val count: Long,
)

data class ProcessReportRowResponse(
    val elementId: String,
    val completedVisits: Long,
    val medianSeconds: Double?,
    val p95Seconds: Double?,
    val meanSeconds: Double,
    val sampleCount: Long,
    val durationBins: List<ProcessReportBinResponse>,
    val metricType: String,
)

data class ProcessDailyReportRowResponse(
    val statDate: String,
    val elementId: String,
    val metricType: String,
    val sampleCount: Long,
    val totalDurationMs: Long,
    val durationBins: List<ProcessReportBinResponse>,
    val bandCounts: List<Int>,
)

data class ProcessReportActiveResponse(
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

data class ProcessCaseDailyRowResponse(
    val statDate: String,
    val sampleCount: Long,
    val totalDurationMs: Long,
)

data class ProcessReportStandardResponse(
    val elementId: String,
    val metricType: String,
    val selectedKind: String?,
    val referenceSeconds: Double?,
    val manualSeconds: Double?,
    val bestSeconds: Double?,
    val recentSeconds: Double?,
    val warningBands: List<Int>,
)

data class ProcessReportResponse(
    val processVersion: Int,
    val from: Instant,
    val until: Instant,
    val slaAvailable: Boolean?,
    val rows: List<ProcessReportRowResponse>,
    val available: Boolean,
    val dailyRows: List<ProcessDailyReportRowResponse>,
    val caseDaily: List<ProcessCaseDailyRowResponse>,
    val endDate: String?,
    val active: List<ProcessReportActiveResponse>,
    val standards: List<ProcessReportStandardResponse>,
)
