package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ListTaskActivitiesUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskActivityQuery
import com.diid.stayflow.task.application.result.TaskPage
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ListTaskActivitiesService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val activities: TaskActivityRepository,
) : ListTaskActivitiesUseCase {
    override fun execute(query: TaskActivityQuery) =
        taskOperation {
            work.execute {
                page(query.page, query.size)
                val actor = access.actor(query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                access.read(actor, task)
                val rows = activities.list(task.accommodationId, task.id, query.page * query.size, query.size + 1)
                // Notes, reasons and staff ids are internal; a guest sees the steps of their own request only.
                val visible =
                    rows.take(query.size).map { it.result() }.map {
                        if (actor.type == "GUEST") it.forGuest() else it
                    }
                TaskPage(visible, query.page, query.size, rows.size > query.size)
            }
        }
}
