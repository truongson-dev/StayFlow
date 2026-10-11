package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadStaffShiftSpansUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.result.StaffShiftSpanResult
import com.diid.stayflow.staff.domain.port.outbound.StaffShiftSpanRepository
import java.time.Instant

class ReadStaffShiftSpansService(
    private val work: StaffUnitOfWork,
    private val shifts: StaffShiftSpanRepository,
) : ReadStaffShiftSpansUseCase {
    override fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffShiftSpanResult> =
        work.execute {
            shifts.find(accommodationId, from, until).map { StaffShiftSpanResult(it.staffId, it.startedAt, it.endsAt) }
        }
}
