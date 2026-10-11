package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.GuestServiceRequestCaseResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessActivityResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseStepResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessDetectionResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessMapBoundsResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessMapEdgeResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessMapNodeResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessMapPointResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessMapResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessSummaryListResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessSummaryResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.TransitionDetectionResponse
import com.diid.stayflow.analytic.application.result.GuestServiceRequestCaseResult
import com.diid.stayflow.analytic.application.result.ProcessMapBoundsResult
import com.diid.stayflow.analytic.application.result.ProcessMapListResult
import com.diid.stayflow.analytic.application.result.ProcessMapResult
import com.diid.stayflow.analytic.domain.model.ProcessActivity

internal fun GuestServiceRequestCaseResult.response() = GuestServiceRequestCaseResponse(processId, processVersion, caseId)

internal fun ProcessMapListResult.response() =
    ProcessSummaryListResponse(
        items.map {
            ProcessSummaryResponse(it.processId, it.processVersion, it.name, it.description, it.status, it.attentionCount, it.activeCount)
        },
        analysisEnabled,
    )

internal fun ProcessMapResult.response() =
    ProcessMapResponse(
        processId,
        processVersion,
        name,
        nodes.map { ProcessMapNodeResponse(it.id, it.type, it.name, it.eventDefinition, it.bounds.response(), it.labelBounds?.response()) },
        edges.map { edge ->
            ProcessMapEdgeResponse(
                edge.id,
                edge.sourceId,
                edge.targetId,
                edge.name,
                edge.waypoints.map { ProcessMapPointResponse(it.x, it.y) },
                edge.labelBounds?.response(),
            )
        },
        detection?.let { found ->
            ProcessDetectionResponse(
                found.processVersion,
                found.unlocked,
                found.finishedCases,
                found.requiredCases,
                found.transitions.map {
                    TransitionDetectionResponse(
                        it.fromElementId,
                        it.elementId,
                        it.status,
                        it.score,
                        it.confidence,
                        it.currentCount,
                        it.baselineCount,
                        it.currentMedianSeconds,
                        it.baselineMedianSeconds,
                        it.slowdownRatio,
                        it.delayedCount,
                        it.reasons,
                    )
                },
            )
        },
        analysisEnabled,
    )

private fun ProcessMapBoundsResult.response() = ProcessMapBoundsResponse(x, y, width, height)

internal fun ProcessActivity.response() =
    ProcessActivityResponse(
        activeTokens,
        cases.map { case ->
            ProcessCaseResponse(
                case.caseId,
                case.status,
                case.lastSequence,
                case.steps.map {
                    ProcessCaseStepResponse(
                        it.elementId,
                        it.sequence,
                        it.incomingFlowIds,
                        it.status,
                        it.enteredAt,
                        it.lifecycle?.name,
                        it.instanceId,
                        it.leftAt,
                        it.taskId,
                        it.assigneeId,
                        it.assignmentKnown,
                        it.processingElapsedSeconds,
                        it.processingThresholdSeconds,
                        it.actorId,
                    )
                },
            )
        },
    )
