package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.StaffAccessResult

/** Internal snapshots, no Authentication callback. */
fun interface ReadStaffAccessBatchUseCase {
    fun execute(
        accommodationId: String,
        staffIds: Set<String>,
    ): List<StaffAccessResult>
}
