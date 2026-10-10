package com.diid.stayflow.analytic.adapter.inbound.web.response

import java.time.Instant

data class ProcessCaseElementResponse(
    val elementId: String,
    val label: String?,
)

data class ProcessCaseVisitResponse(
    val elementId: String,
    val label: String?,
    val elementType: String?,
    val startedAt: Instant,
    val completedAt: Instant?,
    val assigneeId: String?,
    val assigneeName: String?,
)

data class ProcessCaseItemResponse(
    val caseId: String,
    val processId: String,
    val processName: String,
    val status: String,
    val startedAt: Instant,
    val endedAt: Instant?,
    val durationSeconds: Long?,
    val currentStep: ProcessCaseElementResponse?,
    val abortReason: String?,
    val assigneeId: String?,
    val assigneeName: String?,
    val taskId: String?,
    val stepCount: Int,
    val steps: List<ProcessCaseVisitResponse>,
)

data class ProcessCaseListResponse(
    val from: Instant,
    val until: Instant,
    val total: Long,
    val page: Int,
    val size: Int,
    val items: List<ProcessCaseItemResponse>,
)
