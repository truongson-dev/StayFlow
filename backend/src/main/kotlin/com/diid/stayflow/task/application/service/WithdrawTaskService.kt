package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.WithdrawTaskCommand
import com.diid.stayflow.task.application.port.inbound.WithdrawTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class WithdrawTaskService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
) : WithdrawTaskUseCase {
    override fun execute(command: WithdrawTaskCommand) =
        taskOperation {
            work.execute {
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                val saved = tasks.save(task.withdraw(clock.instant()))
                broadcast.cancel(saved)
                channels.archive(saved.accommodationId, saved.id)
                history.append(saved, TaskActor(command.actorType, command.actorId, command.accommodationId), "withdraw")
                process.record(saved, TaskProcessStep.WITHDRAWN, command.actorId)
                // Internal Inventory operation; actor is audit attribution, not a requesting viewer.
                saved.result(canClaim = false)
            }
        }
}
