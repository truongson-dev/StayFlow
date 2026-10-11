package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ListEligibleTaskStaffUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.application.result.TaskStaffResult
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ListEligibleTaskStaffService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
) : ListEligibleTaskStaffUseCase {
    override fun execute(query: TaskQuery) =
        taskOperation {
            work.execute {
                val actor = access.actor(query.accommodationId)
                access.dispatcher(actor, query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                // The current holder is never a reassignment target.
                access
                    .dispatchPool(task)
                    .filter { it.id != task.ownerStaffId }
                    .map { TaskStaffResult(it.id, it.name) }
            }
        }
}
