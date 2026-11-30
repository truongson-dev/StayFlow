package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ListTaskAttachmentsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.exception.TaskFailureKind
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ListTaskAttachmentsService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val attachments: TaskAttachmentRepository,
    private val activities: TaskActivityRepository,
) : ListTaskAttachmentsUseCase {
    override fun execute(query: TaskQuery) =
        taskOperation {
            work.execute {
                val actor = access.actor(query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                access.read(actor, task)
                val removed = activities.removedAttachmentIds(task.accommodationId, task.id)
                attachments
                    .list(task.accommodationId, task.id)
                    .filter { attachment ->
                        if (attachment.purpose !=
                            "evidence"
                        ) {
                            attachment.id !in removed
                        } else {
                            try {
                                access.evidence(actor, task)
                                true
                            } catch (failure: TaskFailure) {
                                if (failure.kind !=
                                    TaskFailureKind.FORBIDDEN
                                ) {
                                    throw failure
                                }
                                false
                            }
                        }
                    }.map { it.result() }
            }
        }
}
