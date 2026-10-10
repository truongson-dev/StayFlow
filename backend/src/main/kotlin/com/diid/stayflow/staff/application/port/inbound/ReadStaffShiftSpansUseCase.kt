package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.result.StaffShiftSpanResult
import java.time.Instant

/** Internal Staff facts; the consuming context must authorize the accommodation before calling. */
fun interface ReadStaffShiftSpansUseCase {
    fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffShiftSpanResult>
}
