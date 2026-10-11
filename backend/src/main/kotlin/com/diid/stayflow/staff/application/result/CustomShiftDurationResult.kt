package com.diid.stayflow.staff.application.result

data class CustomShiftDurationResult(
    val minMinutes: Int,
    val maxMinutes: Int,
    val stepMinutes: Int,
)
