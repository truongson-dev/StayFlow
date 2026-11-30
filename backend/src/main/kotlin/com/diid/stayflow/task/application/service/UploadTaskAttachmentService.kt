package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.UploadTaskAttachmentCommand
import com.diid.stayflow.task.application.port.inbound.UploadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskMediaPolicy
import java.time.Clock
import java.util.UUID

class UploadTaskAttachmentService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
    private val media: TaskMediaStorage,
    private val clock: Clock,
    private val audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
) : UploadTaskAttachmentUseCase {
    override fun execute(command: UploadTaskAttachmentCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.uploadPreflight(actor, command.accommodationId, command.purpose)
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.uploadPreflight(actor, command.accommodationId, command.purpose)
                access.uploadOwner(actor, task, command.purpose)
                val acceptance = TaskMediaPolicy.accept(command.mediaType)
                val stored = media.store(command.input, acceptance)
                work.afterRollback { media.delete(stored.storageKey) }
                TaskMediaPolicy.validateStored(acceptance, stored.mediaType, stored.sizeBytes)
                val attachment =
                    TaskAttachment(
                        UUID.randomUUID().toString(),
                        task.accommodationId,
                        task.id,
                        actor.id.takeIf { actor.type == "STAFF" },
                        actor.id.takeIf {
                            actor.type ==
                                "GUEST"
                        },
                        command.purpose,
                        command.filename
                            ?.substringAfterLast('/')
                            ?.substringAfterLast('\\')
                            ?.take(255),
                        stored.mediaType,
                        stored.sizeBytes,
                        stored.storageKey,
                        clock.instant(),
                    )
                attachments.save(attachment)
                audit.record(
                    com.diid.stayflow.task.application.port.outbound.TaskAuditEvent(
                        task.accommodationId,
                        "task.attachment_uploaded",
                        actor.type,
                        actor.id,
                        "task",
                        task.id,
                        attachment.uploadedAt,
                        details = mapOf("attachmentId" to attachment.id, "purpose" to command.purpose),
                        links = listOfNotNull(task.roomId?.let { "room" to it }, task.reservationId?.let { "reservation" to it }),
                        deduplicationKey = "task-attachment:${attachment.id}",
                    ),
                )
                if (task.internal &&
                    command.purpose == "request"
                ) {
                    tasks.save(task.editContent(task.content, task.updatedAt, clock.instant()))
                }
                attachment.result()
            }
        }
}
