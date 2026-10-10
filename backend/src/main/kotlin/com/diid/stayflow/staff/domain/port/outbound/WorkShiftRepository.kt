package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.WorkShift
import java.time.Instant

interface WorkShiftRepository {
    fun find(
        scope: String,
        staffId: String,
        id: String?,
        lock: Boolean = false,
    ): WorkShift?

    fun due(
        now: Instant,
        limit: Int,
    ): List<WorkShift>

    fun save(shift: WorkShift): WorkShift
}
