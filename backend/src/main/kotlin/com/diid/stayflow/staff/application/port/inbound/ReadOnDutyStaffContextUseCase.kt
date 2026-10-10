package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.result.OnDutyStaffContextResult
import java.time.Instant

/** Internal active profiles with a live shift; does not apply caller-specific role policy. */
fun interface ReadOnDutyStaffContextUseCase {
    fun execute(
        accommodationId: String,
        now: Instant,
    ): List<OnDutyStaffContextResult>
}
