package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.result.MonitoringStaffResult
import java.time.Instant

/** Internal Staff facts; the consuming context must authorize the accommodation before calling. */
fun interface ReadMonitoringStaffUseCase {
    fun read(
        accommodationId: String,
        at: Instant,
    ): List<MonitoringStaffResult>
}
