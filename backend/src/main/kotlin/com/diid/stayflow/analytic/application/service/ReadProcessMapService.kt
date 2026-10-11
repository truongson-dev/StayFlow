package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ReadProcessMapUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.query.ReadProcessMapQuery
import com.diid.stayflow.analytic.application.result.ProcessDetectionResult
import com.diid.stayflow.analytic.application.result.ProcessMapBoundsResult
import com.diid.stayflow.analytic.application.result.ProcessMapEdgeResult
import com.diid.stayflow.analytic.application.result.ProcessMapNodeResult
import com.diid.stayflow.analytic.application.result.ProcessMapPointResult
import com.diid.stayflow.analytic.application.result.ProcessMapResult
import com.diid.stayflow.analytic.application.result.TransitionDetectionResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessDetection
import com.diid.stayflow.analytic.domain.model.ProcessMapBounds
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/** The drawing is the active version clients record against; DiFlow scores the newest version that has finished cases. */
class ReadProcessMapService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val layouts: ProcessMapLayoutReader,
    private val insights: ProcessInsightSource,
    private val boundary: AnalyticBoundary,
) : ReadProcessMapUseCase {
    override fun execute(query: ReadProcessMapQuery): ProcessMapResult =
        boundary.execute {
            authorization.require(identity.current(), query.accommodationId, ProcessMapAccess.PERMISSION)
            val version = processes.activeVersion(query.processId)
            val definition = version?.let { processes.definition(query.processId, it) }
            analyticRequire(definition != null, AnalyticFailureKind.NOT_FOUND, "Process is not active", "ANALYTIC_PROCESS_INACTIVE")
            val layout = layouts.read(definition!!.bpmnXml)
            ProcessMapResult(
                definition.id,
                definition.version,
                definition.name,
                layout.nodes.map {
                    ProcessMapNodeResult(
                        it.id,
                        it.type,
                        it.name,
                        it.eventDefinition,
                        it.bounds.result(),
                        it.labelBounds?.result(),
                    )
                },
                layout.edges.map { edge ->
                    ProcessMapEdgeResult(
                        edge.id,
                        edge.sourceId,
                        edge.targetId,
                        edge.name,
                        edge.waypoints.map { ProcessMapPointResult(it.x, it.y) },
                        edge.labelBounds?.result(),
                    )
                },
                if (query.includeInsights) insights.detection(definition.id, query.accommodationId)?.result() else null,
                insights.enabled,
            )
        }

    private fun ProcessMapBounds.result() = ProcessMapBoundsResult(x, y, width, height)

    private fun ProcessDetection.result() =
        ProcessDetectionResult(
            processVersion,
            unlocked,
            finishedCases,
            requiredCases,
            transitions.map {
                TransitionDetectionResult(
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
}
