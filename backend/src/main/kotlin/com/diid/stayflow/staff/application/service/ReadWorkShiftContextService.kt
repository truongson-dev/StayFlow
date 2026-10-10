package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ReadWorkShiftContextQuery
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository

class ReadWorkShiftContextService(
    private val work: StaffUnitOfWork,
    private val shifts: WorkShiftRepository,
) : ReadWorkShiftContextUseCase {
    override fun execute(input: ReadWorkShiftContextQuery) =
        context { work.execute { shifts.find(input.accommodationId, input.staffId, input.workShiftId, input.lock)?.contextResult() } }
}
