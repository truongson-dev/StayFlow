package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CreateTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock
import java.util.UUID

class CreateTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val channels: TaskChannels,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
) : CreateTaskUseCase {
    override fun execute(command: CreateTaskCommand) =
        taskOperation {
            work.execute {
                val actor = access.actor(command.accommodationId)
                val guest = actor.type == "GUEST"
                val roomId =
                    if (guest) {
                        access.requireGuestCreation(command.accommodationId, command.category)
                        access.reservation(actor, command.accommodationId).roomId
                    } else {
                        access.receptionist(actor, command.accommodationId, "task.task.create")
                        command.roomId?.also { access.requireRoom(command.accommodationId, it) }
                    }
                val link = TaskProcessLink.forCreation(guest, command.caseId)
                val taskId = UUID.randomUUID().toString()
                val now = clock.instant()
                val created =
                    Task.create(
                        taskId,
                        command.accommodationId,
                        roomId,
                        if (guest) actor.id else null,
                        TaskCategory.parse(command.category),
                        command.content.trim(),
                        if (guest) null else actor.id,
                        "manual",
                        now,
                        link ?: TaskProcessLink.staffTask(taskId),
                    )
                // The case rejects a reused or foreign case before the task row exists.
                process.record(created, TaskProcessStep.SUBMITTED, actor.id)
                val task = tasks.save(created)
                if (guest) channels.ensure(task.accommodationId, task.id, "Task ${task.id}")
                history.append(task, actor, "created")
                broadcast.available(task, configuration.read(task.accommodationId))
                if (task.category.urgent) broadcast.urgent(task, actor.id)
                task.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
