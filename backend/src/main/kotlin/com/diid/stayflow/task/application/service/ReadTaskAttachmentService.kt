package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskAttachmentQuery
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadTaskAttachmentService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
) : ReadTaskAttachmentUseCase {
    override fun execute(query: TaskAttachmentQuery) =
        taskOperation {
            work.execute {
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                val actor = access.actor(query.accommodationId)
                access.read(actor, task)
                val attachment = attachments.find(task.accommodationId, task.id, query.attachmentId) ?: missing()
                if (attachment.purpose == "evidence") access.evidence(actor, task)
                attachment.result()
            }
        }
}
