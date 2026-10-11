package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.DownloadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskAttachmentQuery
import com.diid.stayflow.task.application.result.TaskMediaResult
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class DownloadTaskAttachmentService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
    private val media: TaskMediaStorage,
) : DownloadTaskAttachmentUseCase {
    override fun execute(query: TaskAttachmentQuery) =
        taskOperation {
            work.execute {
                val actor = access.actor(query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                access.read(actor, task)
                val attachment = attachments.find(task.accommodationId, task.id, query.attachmentId) ?: missing()
                if (attachment.purpose == "evidence") access.evidence(actor, task)
                // A missing file fails here, before any response starts; the bytes then reopen for each requested range.
                if (!media.exists(attachment.storageKey)) missing()
                TaskMediaResult(attachment.result()) { media.open(attachment.storageKey) }
            }
        }
}
