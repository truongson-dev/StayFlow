package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.result.OnDutyStaffContextResult
import com.diid.stayflow.staff.domain.port.outbound.OnDutyStaffRepository
import java.time.Instant

class ReadOnDutyStaffContextService(
    private val work: StaffUnitOfWork,
    private val staff: OnDutyStaffRepository,
) : ReadOnDutyStaffContextUseCase {
    override fun execute(
        accommodationId: String,
        now: Instant,
    ) = context {
        work.execute { staff.find(accommodationId, now).map { OnDutyStaffContextResult(it.profile.id, it.profile.name, it.shiftEndsAt) } }
    }
}
