package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskOfferUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.application.result.TaskOfferResult
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

/**
 * A notification offered the task to a pool; once someone else holds it, the pool can no longer read the task. This
 * read tells them how the offer ended (still open, taken by whom, finished or cancelled) without the task's chat,
 * attachments or history.
 */
class ReadTaskOfferService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
) : ReadTaskOfferUseCase {
    override fun execute(query: TaskQuery) =
        taskOperation {
            work.execute {
                val actor = access.actor(query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                access.offerOutcome(actor, task)
                TaskOfferResult(
                    task.id,
                    task.roomId,
                    task.category.code,
                    task.content,
                    task.status.code,
                    task.ownerStaffId,
                    task.ownerStaffId?.let { access.staffName(task.accommodationId, it) },
                    task.updatedAt,
                )
            }
        }
}
