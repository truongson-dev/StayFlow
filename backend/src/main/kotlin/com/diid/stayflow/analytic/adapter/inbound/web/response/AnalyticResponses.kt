package com.diid.stayflow.analytic.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

data class GuestServiceRequestCaseResponse(
    val processId: String,
    val processVersion: Int,
    val caseId: String,
)

data class ProcessMapBoundsResponse(
    val x: Double,
    val y: Double,
    val width: Double,
    val height: Double,
)

data class ProcessMapPointResponse(
    val x: Double,
    val y: Double,
)

data class ProcessMapNodeResponse(
    val id: String,
    val type: String,
    val name: String?,
    val eventDefinition: String?,
    val bounds: ProcessMapBoundsResponse,
    val labelBounds: ProcessMapBoundsResponse?,
)

data class ProcessMapEdgeResponse(
    val id: String,
    val sourceId: String,
    val targetId: String,
    val name: String?,
    val waypoints: List<ProcessMapPointResponse>,
    val labelBounds: ProcessMapBoundsResponse?,
)

data class TransitionDetectionResponse(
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

data class ProcessDetectionResponse(
    val processVersion: Int,
    val unlocked: Boolean,
    val finishedCases: Int,
    val requiredCases: Int,
    val transitions: List<TransitionDetectionResponse>,
)

/** `detection` is null while DiFlow cannot answer. */
data class ProcessMapResponse(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val nodes: List<ProcessMapNodeResponse>,
    val edges: List<ProcessMapEdgeResponse>,
    val detection: ProcessDetectionResponse?,
    /** False when this installation has no DiFlow: no verdict will ever come, unlike a null [detection] alone. */
    val analysisEnabled: Boolean,
)

data class ProcessCaseStepResponse(
    val elementId: String,
    val sequence: Long,
    val incomingFlowIds: List<String>,
    val status: String,
    val enteredAt: String,
    val lifecycle: String?,
    val instanceId: String?,
    val leftAt: String?,
    val taskId: String?,
    val assigneeId: String?,
    val assignmentKnown: Boolean,
    val processingElapsedSeconds: Double? = null,
    val processingThresholdSeconds: Double? = null,
    val actorId: String? = null,
)

data class ProcessCaseResponse(
    val caseId: String,
    val status: String,
    val lastSequence: Long,
    val steps: List<ProcessCaseStepResponse>,
)

data class ProcessActivityResponse(
    val activeTokens: Map<String, Int>,
    val cases: List<ProcessCaseResponse>,
)

/** Clients translate [code] with [params]; [message] is English developer text. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AnalyticErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)

data class ProcessSummaryResponse(
    val processId: String,
    val processVersion: Int,
    val name: String,
    val description: String?,
    val status: String?,
    val attentionCount: Int?,
    val activeCount: Int?,
)

data class ProcessSummaryListResponse(
    val items: List<ProcessSummaryResponse>,
    /** False when this installation has no DiFlow: verdicts and live counts stay null for good. */
    val analysisEnabled: Boolean,
)
