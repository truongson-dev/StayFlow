package com.diid.stayflow.staff.application.command

import java.time.Instant

data class AppendStaffActivityCommand(
    val accommodationId: String,
    val staffId: String,
    val action: String,
    val targetType: String,
    val targetId: String?,
    val occurredAt: Instant,
    val details: Map<String, String> = emptyMap(),
    val workShiftId: String? = null,
)
