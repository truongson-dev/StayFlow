package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.AlertGuestMessageCommand
import com.diid.stayflow.task.application.port.inbound.AlertGuestMessageUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * A guest message must reach someone (REQ-04). The holder hears it through the chat; while nobody holds the open
 * request, the dispatchers on duty are told instead, so they can send someone who then reads the conversation.
 */
class AlertGuestMessageService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
) : AlertGuestMessageUseCase {
    override fun execute(command: AlertGuestMessageCommand) =
        taskOperation {
            work.execute {
                val task = tasks.find(command.accommodationId, command.taskId)
                if (task != null && task.guestCreated && !task.terminal && task.ownerStaffId == null) {
                    broadcast.guestMessage(task, command.messageId, command.preview, clock.instant())
                }
            }
        }
}
