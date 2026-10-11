package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.inbound.DeleteInternalTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskNotificationRemoval
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class DeleteInternalTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
    private val media: TaskMediaStorage,
    private val notifications: TaskNotificationRemoval,
    private val process: TaskProcessProgress,
    private val clock: Clock,
    private val audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
) : DeleteInternalTaskUseCase {
    override fun execute(command: TaskCommand) =
        taskOperation {
            work.execute {
                access.receptionist(access.actor(command.accommodationId), command.accommodationId, "task.task.create")
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                access.receptionist(access.actor(command.accommodationId), command.accommodationId, "task.task.create")
                task.requireInternalDelete()
                val keys = attachments.list(task.accommodationId, task.id).map { it.storageKey }
                process.record(task.retract(clock.instant()), TaskProcessStep.WITHDRAWN, access.actor(command.accommodationId).id)
                notifications.remove(task.accommodationId, task.id)
                val actor = access.actor(command.accommodationId)
                audit.record(
                    com.diid.stayflow.task.application.port.outbound.TaskAuditEvent(
                        task.accommodationId,
                        "task.deleted",
                        actor.type,
                        actor.id,
                        "task",
                        task.id,
                        clock.instant(),
                        details = mapOf("status" to task.status.name),
                        links = listOfNotNull(task.roomId?.let { "room" to it }),
                    ),
                )
                tasks.delete(task.accommodationId, task.id)
                work.afterCommit { keys.forEach(media::delete) }
            }
        }
}
