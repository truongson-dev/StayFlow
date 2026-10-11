package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.result.ActiveStaffContextResult

/** Internal active profiles only; the caller owns role and notification policy. */
fun interface ReadActiveStaffContextUseCase {
    fun execute(accommodationId: String): List<ActiveStaffContextResult>
}
