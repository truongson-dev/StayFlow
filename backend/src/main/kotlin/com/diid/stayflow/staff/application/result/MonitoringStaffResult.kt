package com.diid.stayflow.staff.application.result

import java.time.Instant

data class MonitoringStaffResult(
    val id: String,
    val name: String,
    val onDuty: Boolean,
    val shiftStartedAt: Instant?,
    val shiftEndsAt: Instant?,
    val roleCodes: List<String>,
)
