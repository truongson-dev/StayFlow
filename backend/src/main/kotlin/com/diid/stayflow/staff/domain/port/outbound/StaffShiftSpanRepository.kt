package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.StaffShiftSpan
import java.time.Instant

fun interface StaffShiftSpanRepository {
    /** Shifts of the accommodation's staff that overlap [from, until), closed or open. */
    fun find(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffShiftSpan>
}
