package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.inbound.CancelTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class CancelTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
    private val orders: TaskOrders,
) : CancelTaskUseCase {
    override fun execute(command: TaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.requireGuest(actor)
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.requireGuestTask(actor, task)
                val saved = tasks.save(task.cancel(clock.instant()))
                orders.cancelled(saved)
                broadcast.cancel(saved)
                channels.archive(saved.accommodationId, saved.id)
                history.append(saved, actor, "cancel", previous = task)
                process.record(saved, TaskProcessStep.CANCELLED, actor.id)
                saved.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
