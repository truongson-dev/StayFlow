package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.ReleaseHeldTasksCommand
import com.diid.stayflow.task.application.port.inbound.ReleaseHeldTasksUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

/** "Bỏ việc" on the shift-ending prompt: the holder gives back everything they still hold, in one transaction. */
class ReleaseHeldTasksService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val release: TaskRelease,
) : ReleaseHeldTasksUseCase {
    override fun execute(command: ReleaseHeldTasksCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                val reason = Task.handoverReason(command.reason)
                // Lock in id order so two concurrent hand-backs cannot deadlock.
                val held =
                    tasks.held(command.accommodationId, actor.id).mapNotNull { candidate ->
                        tasks.find(command.accommodationId, candidate.id, true)?.takeIf {
                            it.ownerStaffId == actor.id && it.status in setOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED)
                        }
                    }
                actor = access.actor(command.accommodationId)
                val facts = access.claimFacts(actor, command.accommodationId)
                held.map { release.release(it, actor, TaskReleaseTrigger.SHIFT_ENDING, reason).result(facts) }
            }
        }
}
