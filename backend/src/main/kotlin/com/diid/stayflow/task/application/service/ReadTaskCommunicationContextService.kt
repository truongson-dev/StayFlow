package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskCommunicationContextUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.ReadTaskCommunicationContextQuery
import com.diid.stayflow.task.application.result.TaskCommunicationContextResult
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadTaskCommunicationContextService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
) : ReadTaskCommunicationContextUseCase {
    override fun execute(query: ReadTaskCommunicationContextQuery) =
        taskOperation {
            work.execute {
                tasks
                    .find(query.accommodationId, query.requestId)
                    ?.takeIf {
                        it.guestCreated
                    }?.let {
                        TaskCommunicationContextResult(
                            it.id,
                            it.accommodationId,
                            it.reservationId,
                            it.ownerStaffId,
                            it.status.code,
                            it.terminal,
                        )
                    }
            }
        }
}
