package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ExpireDueWorkShiftsUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffExpiryFailures
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.time.Clock

class ExpireDueWorkShiftsService(
    private val work: StaffUnitOfWork,
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val lifecycle: WorkShiftLifecycle,
    private val failures: StaffExpiryFailures,
    private val clock: Clock,
) : ExpireDueWorkShiftsUseCase {
    override fun execute(): Int {
        val now = clock.instant()
        val due = work.execute transaction@{ shifts.due(now, 100) }
        var count = 0
        due.forEach { candidate ->
            try {
                val closed =
                    work.execute transaction@{
                        profiles.find(candidate.accommodationId, candidate.staffId, true) ?: return@transaction false
                        val shift =
                            shifts.find(candidate.accommodationId, candidate.staffId, candidate.id, true) ?: return@transaction false
                        if (shift.endedAt == null && !shift.expectedEndAt.isAfter(now)) {
                            lifecycle.close(shift, now, true)
                            true
                        } else {
                            false
                        }
                    }
                if (closed) count++
            } catch (failure: RuntimeException) {
                failures.report(candidate.id, failure)
            }
        }
        return count
    }
}
