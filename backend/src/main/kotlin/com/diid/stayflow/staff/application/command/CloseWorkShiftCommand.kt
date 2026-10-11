package com.diid.stayflow.staff.application.command

import java.time.Instant

data class CloseWorkShiftCommand(
    val accommodationId: String,
    val staffId: String,
    val workShiftId: String,
    val now: Instant,
    val expired: Boolean = false,
)
