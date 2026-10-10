package com.diid.stayflow.staff.application.result

import java.time.Instant

data class StaffShiftSpanResult(
    val staffId: String,
    val startedAt: Instant,
    val endsAt: Instant,
)
