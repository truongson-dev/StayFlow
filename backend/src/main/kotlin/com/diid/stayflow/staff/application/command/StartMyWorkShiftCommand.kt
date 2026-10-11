package com.diid.stayflow.staff.application.command

data class StartMyWorkShiftCommand(
    val accommodationId: String,
    val durationHours: Int? = null,
    val resume: Boolean = false,
    val durationMinutes: Int? = null,
)
