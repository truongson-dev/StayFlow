package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.ReassignTaskCommand
import com.diid.stayflow.task.application.port.inbound.ReassignTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/** Reception hands a held task straight to another on-duty staff member who can do it. */
class ReassignTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val process: TaskProcessProgress,
    private val clock: Clock,
) : ReassignTaskUseCase {
    override fun execute(command: ReassignTaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                val reason = Task.handoverReason(command.reason) ?: invalid("Reason is required", "TASK_REASON_REQUIRED")
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                val holder = task.ownerStaffId
                val reassigned = task.reassign(command.staffId, clock.instant())
                if (access.dispatchPool(task).none { it.id == command.staffId }) forbidden()
                val saved = tasks.save(reassigned)
                broadcast.assigned(saved, actor.id)
                history.append(
                    saved,
                    actor,
                    "reassign",
                    mapOf("fromStaffId" to requireNotNull(holder), "toStaffId" to command.staffId, "reason" to reason),
                    previous = task,
                )
                process.record(saved, TaskProcessStep.REASSIGNED, actor.id, command.staffId, holder)
                saved.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
