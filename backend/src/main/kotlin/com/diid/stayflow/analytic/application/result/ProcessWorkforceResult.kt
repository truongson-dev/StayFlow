package com.diid.stayflow.analytic.application.result

import java.time.Instant

data class CompletedProcessWork(
    val taskId: String,
    val caseId: String,
    val elementId: String,
    val completedAt: Instant,
)

data class ProcessStaffWorkload(
    val id: String,
    val name: String,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val completedSince: Instant,
    val completedCount: Long,
    val completed: List<CompletedProcessWork>,
    val roleCodes: List<String>,
)

data class ProcessWorkforceResult(
    val items: List<ProcessStaffWorkload>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
    val observedAt: Instant,
)
