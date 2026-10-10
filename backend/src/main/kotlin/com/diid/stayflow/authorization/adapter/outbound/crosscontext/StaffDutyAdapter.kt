package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.staff.application.query.ReadWorkShiftContextQuery
import java.time.Clock

class StaffDutyAdapter(
    private val shifts: ReadWorkShiftContextUseCase,
    private val clock: Clock,
) : StaffDutyReader {
    override fun onDuty(
        accommodationId: String,
        staffId: String,
        lock: Boolean,
    ): Boolean {
        val shift = shifts.execute(ReadWorkShiftContextQuery(accommodationId, staffId, lock = lock)) ?: return false
        val now = clock.instant()
        return shift.endedAt == null && !now.isBefore(shift.startedAt) && now.isBefore(shift.expectedEndAt)
    }
}
