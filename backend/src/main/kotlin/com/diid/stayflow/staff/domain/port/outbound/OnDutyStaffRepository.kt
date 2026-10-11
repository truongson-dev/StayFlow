package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.OnDutyStaff
import java.time.Instant

fun interface OnDutyStaffRepository {
    fun find(
        accommodationId: String,
        now: Instant,
    ): List<OnDutyStaff>
}
