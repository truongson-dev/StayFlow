package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadOpenTaskFactsUseCase
import com.diid.stayflow.task.application.port.outbound.OpenTaskFactsReader
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.OpenTaskFactsQuery
import com.diid.stayflow.task.application.result.OpenTaskFactsResult
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.model.TaskCategory

class ReadOpenTaskFactsService(
    private val work: TaskUnitOfWork,
    private val tasks: OpenTaskFactsReader,
) : ReadOpenTaskFactsUseCase {
    override fun execute(query: OpenTaskFactsQuery) =
        taskOperation {
            if (query.accommodationId.isBlank()) invalid("Accommodation is required")
            if (query.limit !in 1..MAX_LIMIT) invalid("At most $MAX_LIMIT stale tasks can be read at once")
            query.staleCategories.forEach { TaskCategory.parse(it) }
            work.execute {
                OpenTaskFactsResult(
                    tasks.countOpenByCategory(query.accommodationId),
                    tasks.oldestOpen(query.accommodationId, query.staleCategories, query.staleBefore, query.limit, query.openAt),
                    tasks.countStale(query.accommodationId, query.staleCategories, query.staleBefore, query.openAt),
                )
            }
        }

    private companion object {
        const val MAX_LIMIT = 200
    }
}
