package com.diid.stayflow.staff.adapter.inbound.web.request

data class StartMyWorkShiftRequest(
    val durationHours: Int? = null,
    val resume: Boolean = false,
    val durationMinutes: Int? = null,
)
