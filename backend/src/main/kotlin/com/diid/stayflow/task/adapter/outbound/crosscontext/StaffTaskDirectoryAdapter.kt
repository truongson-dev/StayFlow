package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.domain.model.TaskStaff
import java.time.Instant

class StaffTaskDirectoryAdapter(
    private val staff: ReadOnDutyStaffContextUseCase,
    private val identities: ReadStaffIdentityContextUseCase,
    private val activeStaff: ReadActiveStaffContextUseCase,
) : TaskStaffDirectory {
    override fun allActive(scope: String) = taskContext { activeStaff.execute(scope).map { TaskStaff(it.id, it.name) } }

    override fun active(
        scope: String,
        id: String,
    ) = taskContext {
        identities.execute(ReadStaffIdentityContextQuery(scope, staffId = id))?.active ==
            true
    }

    override fun name(
        scope: String,
        id: String,
    ) = taskContext { identities.execute(ReadStaffIdentityContextQuery(scope, staffId = id))?.name }

    override fun onDuty(
        scope: String,
        now: Instant,
    ) = taskContext { staff.execute(scope, now).map { TaskStaff(it.id, it.name, it.expectedEndAt) } }
}
