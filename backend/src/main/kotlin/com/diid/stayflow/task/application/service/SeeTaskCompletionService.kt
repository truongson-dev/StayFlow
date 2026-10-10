package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.inbound.SeeTaskCompletionUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * The guest of a request opened it and saw it completed. The task keeps nothing of this: the fact goes to the process
 * as it happened, and a process that already has it takes it as nothing new.
 */
class SeeTaskCompletionService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val clock: Clock,
    private val process: TaskProcessProgress,
) : SeeTaskCompletionUseCase {
    override fun execute(command: TaskCommand) =
        taskOperation {
            work.execute {
                val actor = access.actor(command.accommodationId)
                access.requireGuest(actor)
                val task = tasks.find(command.accommodationId, command.taskId) ?: missing()
                access.requireGuestTask(actor, task)
                task.requireCompleted()
                process.record(task, TaskProcessStep.COMPLETION_SEEN, actor.id, at = clock.instant())
                task.result(access.claimFacts(actor, command.accommodationId)).forGuest()
            }
        }
}
