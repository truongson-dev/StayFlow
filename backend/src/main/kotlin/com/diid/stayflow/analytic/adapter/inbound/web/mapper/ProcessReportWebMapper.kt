package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseDailyRowResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessDailyReportRowResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessReportActiveResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessReportBinResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessReportResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessReportRowResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessReportStandardResponse
import com.diid.stayflow.analytic.application.result.ProcessReportResult

internal fun ProcessReportResult.response() =
    ProcessReportResponse(
        processVersion,
        from,
        until,
        slaAvailable,
        rows.map { row ->
            ProcessReportRowResponse(
                row.elementId,
                row.completedVisits,
                row.medianSeconds,
                row.p95Seconds,
                row.meanSeconds,
                row.sampleCount,
                row.durationBins.map { ProcessReportBinResponse(it.lowerBoundSeconds, it.upperBoundSeconds, it.count) },
                row.metricType,
            )
        },
        available,
        dailyRows.map { row ->
            ProcessDailyReportRowResponse(
                row.statDate,
                row.elementId,
                row.metricType,
                row.sampleCount,
                row.totalDurationMs,
                row.durationBins.map { ProcessReportBinResponse(it.lowerBoundSeconds, it.upperBoundSeconds, it.count) },
                row.bandCounts,
            )
        },
        caseDaily.map { ProcessCaseDailyRowResponse(it.statDate, it.sampleCount, it.totalDurationMs) },
        endDate,
        active.map { row ->
            ProcessReportActiveResponse(
                row.caseId,
                row.instanceId,
                row.elementId,
                row.metricType,
                row.elapsedSeconds,
                row.historicalMeanSeconds,
                row.percentOfHistoricalMean,
                row.thresholdSeconds,
                row.slow,
            )
        },
        standards.map {
            ProcessReportStandardResponse(
                it.elementId,
                it.metricType,
                it.selectedKind,
                it.referenceSeconds,
                it.manualSeconds,
                it.bestSeconds,
                it.recentSeconds,
                it.warningBands,
            )
        },
    )
