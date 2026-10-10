package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskOutcomesQuery
import com.diid.stayflow.task.application.result.TaskOutcomeResult
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadTaskOutcomesService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
) : ReadTaskOutcomesUseCase {
    override fun execute(query: TaskOutcomesQuery) =
        taskOperation {
            if (query.taskIds.size > 100) invalid("At most 100 tasks can be read at once")
            if (query.taskIds.isEmpty()) return@taskOperation emptyList()
            work.execute {
                tasks.findAll(query.accommodationId, query.taskIds).map { task ->
                    // A completed task is terminal, so its last update is the completion instant.
                    val completedAt = if (task.status == TaskStatus.COMPLETED) task.updatedAt else null
                    TaskOutcomeResult(
                        task.id,
                        task.category.code,
                        task.status.code,
                        completedAt,
                        task.ownerStaffId.takeIf { task.status == TaskStatus.COMPLETED },
                    )
                }
            }
        }
}
