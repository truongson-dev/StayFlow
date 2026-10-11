package com.diid.stayflow.analytic.application.result

import java.time.Instant

data class StaffLoadPoint(
    val at: Instant,
    val loadPercent: Int,
)

data class StaffWork(
    val taskId: String,
    val caseId: String,
    val processId: String,
    val elementId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
)

data class StaffPerformance(
    val id: String,
    val name: String,
    val roleCodes: List<String>,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val openCount: Int,
    val completedCount: Int,
    /** Mean seconds of the finished work; null when none finished, never zero. */
    val meanSeconds: Double?,
    /** Capacity over the last hour on shift; the live reading, zero when none of it was on shift. */
    val currentLoadPercent: Int,
    /** Share of the shift time in the window that had work in hand; null when the person had no shift in it. */
    val averageLoadPercent: Int?,
    /** The busiest bucket of the series; null when the series is empty. */
    val peakLoadPercent: Int?,
    val series: List<StaffLoadPoint>,
    val openWork: List<StaffWork>,
    val recentWork: List<StaffWork>,
)

data class StaffPerformanceResult(
    val from: Instant,
    val until: Instant,
    val bucketMinutes: Int,
    val items: List<StaffPerformance>,
)
