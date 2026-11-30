package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.result.TaskOutcomeResult
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadCheckoutInspectionsService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
) : ReadCheckoutInspectionsUseCase {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ) = taskOperation {
        work.execute {
            tasks.latestForOrigins(accommodationId, reservationIds, CreateCheckoutInspectionTaskService.ORIGIN).associate {
                requireNotNull(it.reservationId) to
                    TaskOutcomeResult(
                        it.id,
                        it.category.code,
                        it.status.code,
                        it.updatedAt.takeIf { _ ->
                            it.status == TaskStatus.COMPLETED
                        },
                    )
            }
        }
    }
}
