package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class StaffLoadPointResponse(
    val at: Instant,
    val loadPercent: Int,
)

data class StaffWorkResponse(
    val taskId: String,
    val caseId: String,
    val processId: String,
    val elementId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
)

data class StaffPerformanceResponse(
    val id: String,
    val name: String,
    val roleCodes: List<String>,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val openCount: Int,
    val completedCount: Int,
    val meanSeconds: Double?,
    val currentLoadPercent: Int,
    val averageLoadPercent: Int?,
    val peakLoadPercent: Int?,
    val series: List<StaffLoadPointResponse>,
    val openWork: List<StaffWorkResponse>,
    val recentWork: List<StaffWorkResponse>,
)

data class StaffPerformanceListResponse(
    val from: Instant,
    val until: Instant,
    val bucketMinutes: Int,
    val items: List<StaffPerformanceResponse>,
)
