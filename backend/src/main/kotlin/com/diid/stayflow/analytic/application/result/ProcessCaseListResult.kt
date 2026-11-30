package com.diid.stayflow.analytic.application.result

import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import java.time.Instant

data class ProcessCaseVisitResult(
    val elementId: String,
    val label: String?,
    /** BPMN element name as drawn (`userTask`, `exclusiveGateway`, ...); null when the definition does not draw it. */
    val elementType: String?,
    val startedAt: Instant,
    val completedAt: Instant?,
    val assigneeId: String?,
    val assigneeName: String?,
)

data class ProcessCaseElementResult(
    val elementId: String,
    val label: String?,
)

data class ProcessCaseItemResult(
    val caseId: String,
    val processId: String,
    val processName: String,
    val status: ProcessCaseStatus,
    val startedAt: Instant,
    val endedAt: Instant?,
    /** Wall-clock seconds from start to end, or to now while running; null when the case has no known end. */
    val durationSeconds: Long?,
    /** Where an open case stands now; null once it ended. */
    val currentStep: ProcessCaseElementResult?,
    val abortReason: String?,
    val assigneeId: String?,
    val assigneeName: String?,
    val taskId: String?,
    /** Visits in the whole case; [steps] keeps the latest ones. */
    val stepCount: Int,
    val steps: List<ProcessCaseVisitResult>,
)

data class ProcessCaseListResult(
    val from: Instant,
    val until: Instant,
    val total: Long,
    val page: Int,
    val size: Int,
    val items: List<ProcessCaseItemResult>,
)
