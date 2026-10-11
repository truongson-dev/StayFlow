package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.application.query.ListProcessMapsQuery
import com.diid.stayflow.analytic.application.result.ProcessMapListResult
import com.diid.stayflow.analytic.application.result.ProcessSummaryResult
import com.diid.stayflow.analytic.domain.model.health
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository

/** The list stays readable while DiFlow cannot answer: such a process is named without a verdict. */
class ListProcessMapsService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val processes: BpmnProcessRepository,
    private val insights: ProcessInsightSource,
    private val boundary: AnalyticBoundary,
) : ListProcessMapsUseCase {
    override fun execute(query: ListProcessMapsQuery): ProcessMapListResult =
        boundary.execute {
            authorization.require(identity.current(), query.accommodationId, ProcessMapAccess.PERMISSION)
            val items =
                processes.activeProcesses().map { process ->
                    val health = if (query.includeInsights) insights.detection(process.id, query.accommodationId)?.health() else null
                    ProcessSummaryResult(
                        process.id,
                        process.version,
                        process.name,
                        process.description,
                        health?.status,
                        health?.attentionCount,
                        if (query.includeInsights) insights.activity(process.id, query.accommodationId)?.activeCount else null,
                    )
                }
            ProcessMapListResult(items, insights.enabled)
        }
}
