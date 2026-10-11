package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.StaffRosterMember
import java.time.Instant

fun interface StaffRosterRepository {
    fun find(
        accommodationId: String,
        now: Instant,
    ): List<StaffRosterMember>
}
