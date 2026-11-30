package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.inbound.ClaimTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class ClaimTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
) : ClaimTaskUseCase {
    override fun execute(command: TaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.requirePermission(actor, command.accommodationId, "task.task.claim")
                access.requireStaff(actor)
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                access.requirePermission(actor, command.accommodationId, "task.task.claim")
                val facts = access.claimFacts(actor, command.accommodationId)
                facts.requireClaimAccess(task)
                val sla = configuration.read(task.accommodationId)
                val saved = tasks.save(task.claim(actor.id, clock.instant(), sla, access.roles(actor, task.accommodationId)))
                broadcast.assigned(saved, actor.id)
                history.append(saved, actor, "claim", previous = task)
                process.record(saved, TaskProcessStep.CLAIMED, actor.id)
                saved.result(facts)
            }
        }
}
