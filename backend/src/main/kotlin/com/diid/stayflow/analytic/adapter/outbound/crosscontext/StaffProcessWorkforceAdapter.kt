package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffFact
import com.diid.stayflow.staff.application.port.inbound.ReadMonitoringStaffUseCase
import java.time.Instant

class StaffProcessWorkforceAdapter(
    private val staff: ReadMonitoringStaffUseCase,
) : ProcessStaffDirectory {
    override fun read(
        accommodationId: String,
        at: Instant,
    ) = staff.read(accommodationId, at).map {
        ProcessStaffFact(it.id, it.name, it.onDuty, it.shiftStartedAt, it.shiftEndsAt, it.roleCodes)
    }
}
