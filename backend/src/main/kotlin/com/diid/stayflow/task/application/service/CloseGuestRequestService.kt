package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CloseGuestRequestCommand
import com.diid.stayflow.task.application.port.inbound.CloseGuestRequestUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * Reception closes a guest request it will not serve, as OPERA closes a service request with a reason (REQ-02): the
 * request ends `cancelled_by_reception` whether or not someone holds it, its notices and chat close, a guest order it
 * carries is cancelled with the same reason, and the case is aborted where it waits (`withdrawn`).
 */
class CloseGuestRequestService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
    private val orders: TaskOrders,
) : CloseGuestRequestUseCase {
    override fun execute(command: CloseGuestRequestCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                val reason = Task.handoverReason(command.reason) ?: invalid("Reason is required", "TASK_REASON_REQUIRED")
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.dispatcher(actor, command.accommodationId)
                val saved = tasks.save(task.withdraw(clock.instant()))
                orders.withdrawn(saved, actor.id, reason)
                broadcast.cancel(saved)
                channels.archive(saved.accommodationId, saved.id)
                // The trigger tells reception's reason apart from the checkout codes other withdrawals record.
                val details = mapOf("trigger" to TaskReleaseTrigger.DISPATCHER.code, "reason" to reason)
                history.append(saved, actor, "withdraw", details, previous = task)
                process.record(saved, TaskProcessStep.WITHDRAWN, actor.id)
                saved.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
