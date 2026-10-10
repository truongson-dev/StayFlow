package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.reporting.application.port.outbound.ReportingTasks
import com.diid.stayflow.reporting.domain.model.OpenTaskFacts
import com.diid.stayflow.reporting.domain.model.StaleTaskFact
import com.diid.stayflow.task.application.port.inbound.ReadOpenTaskFactsUseCase
import com.diid.stayflow.task.application.query.OpenTaskFactsQuery
import java.time.Instant

class TaskReportingAdapter(
    private val openTasks: ReadOpenTaskFactsUseCase,
) : ReportingTasks {
    override fun open(
        accommodationId: String,
        staleCategories: Set<String>,
        staleBefore: Instant,
        openAt: Instant?,
    ): OpenTaskFacts =
        reportingContext {
            val facts = openTasks.execute(OpenTaskFactsQuery(accommodationId, staleCategories, staleBefore, STALE_LIMIT, openAt))
            OpenTaskFacts(facts.openByCategory, facts.stale.map { StaleTaskFact(it.taskId, it.roomId, it.createdAt) }, facts.staleTotal)
        }

    private companion object {
        const val STALE_LIMIT = 200
    }
}
