package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class CompletedProcessWorkResponse(
    val taskId: String,
    val caseId: String,
    val elementId: String,
    val completedAt: Instant,
)

data class ProcessStaffWorkloadResponse(
    val id: String,
    val name: String,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val completedSince: Instant,
    val completedCount: Long,
    val completed: List<CompletedProcessWorkResponse>,
    val roleCodes: List<String>,
)

data class ProcessWorkforceResponse(
    val items: List<ProcessStaffWorkloadResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
    val observedAt: Instant,
)
