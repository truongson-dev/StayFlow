package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.ReleaseTaskCommand
import com.diid.stayflow.task.application.port.inbound.ReleaseTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

/** The holder gives a task back (reason optional), or reception takes it back from them (reason required). */
class ReleaseTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val release: TaskRelease,
) : ReleaseTaskUseCase {
    override fun execute(command: ReleaseTaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                val reason = Task.handoverReason(command.reason)
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                val trigger =
                    if (task.ownerStaffId == actor.id) {
                        TaskReleaseTrigger.SELF
                    } else {
                        access.dispatcher(actor, command.accommodationId)
                        if (reason == null) invalid("Reason is required", "TASK_REASON_REQUIRED")
                        TaskReleaseTrigger.DISPATCHER
                    }
                release.release(task, actor, trigger, reason).result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
