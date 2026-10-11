package com.diid.stayflow.staff.application.port.outbound

import java.time.Instant

fun interface StaffSessions {
    fun revoke(
        staffId: String,
        scope: String,
        now: Instant,
    )
}
