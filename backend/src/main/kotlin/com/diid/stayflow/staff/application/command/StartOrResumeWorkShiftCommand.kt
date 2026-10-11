package com.diid.stayflow.staff.application.command

import java.time.Instant

data class StartOrResumeWorkShiftCommand(
    val accommodationId: String,
    val staffId: String,
    val durationHours: Int? = null,
    val resume: Boolean = false,
    val now: Instant,
    val durationMinutes: Int? = null,
)
