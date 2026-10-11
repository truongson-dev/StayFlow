package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.EditInternalTaskCommand
import com.diid.stayflow.task.application.port.inbound.EditInternalTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskMediaPolicy
import java.time.Clock
import java.util.UUID

class EditInternalTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
    private val activities: TaskActivityRepository,
    private val media: TaskMediaStorage,
    private val history: TaskHistory,
    private val clock: Clock,
) : EditInternalTaskUseCase {
    override fun execute(command: EditInternalTaskCommand) =
        taskOperation {
            work.execute transaction@{
                access.receptionist(access.actor(command.accommodationId), command.accommodationId, "task.task.create")
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                val actor = access.actor(command.accommodationId)
                access.receptionist(actor, command.accommodationId, "task.task.create")
                val edited = task.editContent(command.content, command.expectedUpdatedAt, clock.instant())
                val removedPreviously = activities.removedAttachmentIds(task.accommodationId, task.id)
                val current =
                    attachments.list(task.accommodationId, task.id).filter {
                        it.purpose == "request" &&
                            it.id !in removedPreviously
                    }
                if (!current.map { it.id }.containsAll(
                        command.retainedAttachmentIds,
                    )
                ) {
                    invalid("Only current request attachments can be retained")
                }
                val removed = current.filter { it.id !in command.retainedAttachmentIds }
                if (task.content == command.content && removed.isEmpty() &&
                    command.files.isEmpty()
                ) {
                    return@transaction task.result(access.claimFacts(actor, command.accommodationId))
                }
                val added =
                    command.files.map { file ->
                        val acceptance = TaskMediaPolicy.accept(file.mediaType)
                        val stored = media.store(file.input, acceptance)
                        work.afterRollback { media.delete(stored.storageKey) }
                        TaskMediaPolicy.validateStored(acceptance, stored.mediaType, stored.sizeBytes)
                        TaskAttachment(
                            UUID.randomUUID().toString(),
                            task.accommodationId,
                            task.id,
                            actor.id,
                            null,
                            "request",
                            file.filename
                                ?.substringAfterLast('/')
                                ?.substringAfterLast('\\')
                                ?.take(255),
                            stored.mediaType,
                            stored.sizeBytes,
                            stored.storageKey,
                            edited.updatedAt,
                        ).also(attachments::save)
                    }
                val saved = tasks.save(edited)
                history.append(
                    saved,
                    actor,
                    "edited",
                    mapOf(
                        "previousContent" to task.content,
                        "content" to saved.content,
                        "removedAttachmentIds" to removed.joinToString(",") { it.id },
                        "addedAttachmentIds" to added.joinToString(",") { it.id },
                    ),
                    previous = task,
                )
                saved
                    .result(
                        access.claimFacts(actor, command.accommodationId),
                    ).copy(lastEditedAt = saved.updatedAt, lastEditedByStaffId = actor.id)
            }
        }
}
