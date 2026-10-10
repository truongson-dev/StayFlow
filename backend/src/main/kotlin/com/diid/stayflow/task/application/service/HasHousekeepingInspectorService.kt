package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.HasHousekeepingInspectorUseCase
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.service.TaskAccessPolicy

class HasHousekeepingInspectorService(
    private val work: TaskUnitOfWork,
    private val directory: TaskStaffDirectory,
    private val authorization: TaskAuthorization,
    private val policy: TaskAccessPolicy,
) : HasHousekeepingInspectorUseCase {
    override fun execute(accommodationId: String): Boolean =
        taskOperation {
            work.execute {
                val staff = directory.allActive(accommodationId)
                val access = authorization.access(accommodationId, staff.map { it.id }.toSet())
                staff.any { policy.canInspect(access[it.id]) }
            }
        }
}
