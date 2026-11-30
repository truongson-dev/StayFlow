package com.diid.stayflow.staff.application.result

import java.time.Instant

data class WorkShiftContextResult(
    val id: String,
    val staffId: String,
    val accommodationId: String,
    val startedAt: Instant,
    val expectedEndAt: Instant,
    val endedAt: Instant?,
)
