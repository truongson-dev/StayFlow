package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.port.inbound.AssignTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class AssignTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
) : AssignTaskUseCase {
    override fun execute(command: AssignTaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                if (access.dispatchPool(task).none { it.id == command.staffId }) forbidden()
                val now = clock.instant()
                val sla = configuration.read(task.accommodationId)
                val early = task.status == TaskStatus.BROADCASTED && task.dispatchedEarly(sla, now)
                val saved = tasks.save(task.assign(command.staffId, now, sla))
                broadcast.assigned(saved, actor.id)
                history.append(saved, actor, "assign", previous = task)
                // An assignment before the deadline skipped the escalation timer; the case records it as such.
                process.record(saved, if (early) TaskProcessStep.DISPATCHED else TaskProcessStep.ASSIGNED, actor.id, command.staffId)
                saved.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
