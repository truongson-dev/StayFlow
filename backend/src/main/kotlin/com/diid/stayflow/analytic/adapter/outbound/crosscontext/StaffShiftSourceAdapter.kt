package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.StaffShift
import com.diid.stayflow.analytic.application.port.outbound.StaffShiftSource
import com.diid.stayflow.staff.application.port.inbound.ReadStaffShiftSpansUseCase
import java.time.Instant

class StaffShiftSourceAdapter(
    private val staff: ReadStaffShiftSpansUseCase,
) : StaffShiftSource {
    override fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ) = staff.read(accommodationId, from, until).map { StaffShift(it.staffId, it.startedAt, it.endsAt) }
}
