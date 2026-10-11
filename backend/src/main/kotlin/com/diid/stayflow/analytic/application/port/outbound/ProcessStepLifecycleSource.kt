package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import java.time.Instant

/** Lifecycle facts bounded by the exact DiFlow snapshot; no future or other-hotel events may leak into it. */
fun interface ProcessStepLifecycleSource {
    fun read(
        processId: String,
        accommodationId: String,
        activity: ProcessActivity,
    ): Map<ProcessStepKey, ProcessStepFacts>
}

data class ProcessStepFacts(
    val instanceId: String,
    val lifecycle: ProcessLifecycle,
    val leftAt: Instant?,
    val taskId: String?,
    val assigneeId: String?,
    val assignmentKnown: Boolean,
    val processingElapsedSeconds: Double? = null,
    val processingThresholdSeconds: Double? = null,
    val actorId: String? = null,
)

data class ProcessStepKey(
    val caseId: String,
    val enteredSequence: Long,
)
