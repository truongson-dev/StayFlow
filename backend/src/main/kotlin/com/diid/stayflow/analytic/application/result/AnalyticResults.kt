package com.diid.stayflow.analytic.application.result

import java.time.Instant

data class GuestServiceRequestCaseResult(
    val processId: String,
    val processVersion: Int,
    val caseId: String,
)

/** The checkout case a departing booking room reports into (BPMN-04). */
data class CheckoutCaseResult(
    val bookingRoomId: String,
    val caseId: String,
)

/** The open checkout case of each room of the step; a room is absent while no checkout process is active. */
data class CheckoutProgressResult(
    val cases: List<CheckoutCaseResult>,
)

/** [abandoned] cases were aborted at entry; [failedCaseIds] are retried by the next sweep. */
data class AbandonGuestServiceRequestsResult(
    val abandoned: Int,
    val failedCaseIds: List<String>,
)

/**
 * [nextAttemptAt] is the earliest time an unsent event becomes due, or null when the queue is empty.
 * [paused] means DiFlow was unreachable, so new events should wait until [nextAttemptAt].
 */
data class DispatchProcessEventsResult(
    val nextAttemptAt: Instant?,
    val paused: Boolean,
)

data class BpmnProcessDefinitionResult(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val description: String?,
    val bpmnXml: String,
)

data class ProcessMapBoundsResult(
    val x: Double,
    val y: Double,
    val width: Double,
    val height: Double,
)

data class ProcessMapPointResult(
    val x: Double,
    val y: Double,
)

data class ProcessMapNodeResult(
    val id: String,
    val type: String,
    val name: String?,
    val eventDefinition: String?,
    val bounds: ProcessMapBoundsResult,
    val labelBounds: ProcessMapBoundsResult?,
)

data class ProcessMapEdgeResult(
    val id: String,
    val sourceId: String,
    val targetId: String,
    val name: String?,
    val waypoints: List<ProcessMapPointResult>,
    val labelBounds: ProcessMapBoundsResult?,
)

data class TransitionDetectionResult(
    val fromElementId: String?,
    val elementId: String,
    val status: String,
    val score: Double?,
    val confidence: Double,
    val currentCount: Int,
    val baselineCount: Int,
    val currentMedianSeconds: Double,
    val baselineMedianSeconds: Double,
    val slowdownRatio: Double?,
    val delayedCount: Int?,
    val reasons: List<String>,
)

data class ProcessDetectionResult(
    val processVersion: Int,
    val unlocked: Boolean,
    val finishedCases: Int,
    val requiredCases: Int,
    val transitions: List<TransitionDetectionResult>,
)

/**
 * [detection] is null while DiFlow cannot answer; the drawing is still served so the screen stays usable.
 * [analysisEnabled] is false when this installation has no DiFlow at all, so no verdict will ever come.
 */
data class ProcessMapResult(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val nodes: List<ProcessMapNodeResult>,
    val edges: List<ProcessMapEdgeResult>,
    val detection: ProcessDetectionResult?,
    val analysisEnabled: Boolean,
)

/** The active processes; [analysisEnabled] is false when this installation has no DiFlow at all. */
data class ProcessMapListResult(
    val items: List<ProcessSummaryResult>,
    val analysisEnabled: Boolean,
)

/** [status] and [attentionCount] are null while DiFlow has no verdict to give, [activeCount] while it cannot report live work. */
data class ProcessSummaryResult(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val description: String?,
    val status: String?,
    val attentionCount: Int?,
    val activeCount: Int?,
)
