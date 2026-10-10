package com.diid.stayflow.staff.adapter.inbound.web.response

data class CustomShiftDurationResponse(
    val minMinutes: Int,
    val maxMinutes: Int,
    val stepMinutes: Int,
)
