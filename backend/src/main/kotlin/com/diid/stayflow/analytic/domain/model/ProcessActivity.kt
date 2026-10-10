package com.diid.stayflow.analytic.domain.model

/** One flow node instance a case entered. `sequence` orders the steps of a case; `incomingFlowIds` is the route it arrived by. */
data class ProcessCaseStep(
    val elementId: String,
    val sequence: Long,
    val incomingFlowIds: List<String>,
    val status: String,
    val enteredAt: String,
    /** The latest clock-changing lifecycle at this snapshot; REASSIGN/OBSERVE preserve it. Null without local evidence. */
    val lifecycle: ProcessLifecycle? = null,
    /** Exact outbox activity instance matching the DiFlow entry sequence. */
    val instanceId: String? = null,
    /** When this activity instance completed or was aborted; null while it is still open or unknown. */
    val leftAt: String? = null,
    /** Business task reference carried by this activity's outbox facts, when present. */
    val taskId: String? = null,
    /** Explicit current assignee carried by this activity's outbox facts, never inferred from its actor. */
    val assigneeId: String? = null,
    /** True only when the matching outbox facts identify a task assignment state. */
    val assignmentKnown: Boolean = false,
    /** Active processing clock, excluding recorded suspension intervals. Null without local START evidence. */
    val processingElapsedSeconds: Double? = null,
    /** Threshold captured on START, not a policy changed after this work began. */
    val processingThresholdSeconds: Double? = null,
    /** Latest event actor of this activity instance; it may be a guest, and never stands in for [assigneeId]. */
    val actorId: String? = null,
)

/** A running case, or one DiFlow still reports shortly after it ended, with the steps a viewer may need to replay. */
data class ProcessCase(
    val caseId: String,
    val status: String,
    val lastSequence: Long,
    val steps: List<ProcessCaseStep>,
)

/** Where work stands in one process of one accommodation: counts by BPMN element ID and the cases behind them. */
data class ProcessActivity(
    val activeTokens: Map<String, Int>,
    val cases: List<ProcessCase>,
) {
    val activeCount: Int get() = activeTokens.values.sum()
}
