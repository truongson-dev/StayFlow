package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.CheckoutInspectionQuery
import com.diid.stayflow.task.application.result.TaskOutcomeResult
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadCheckoutInspectionService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
) : ReadCheckoutInspectionUseCase {
    override fun execute(query: CheckoutInspectionQuery): TaskOutcomeResult? =
        taskOperation {
            work.execute {
                tasks
                    .latestForOrigin(
                        query.accommodationId,
                        query.reservationId,
                        CreateCheckoutInspectionTaskService.ORIGIN,
                    )?.let {
                        TaskOutcomeResult(
                            it.id,
                            it.category.code,
                            it.status.code,
                            it.updatedAt.takeIf { _ ->
                                it.status == TaskStatus.COMPLETED
                            },
                            it.ownerStaffId.takeIf { _ -> it.status == TaskStatus.COMPLETED },
                        )
                    }
            }
        }
}
