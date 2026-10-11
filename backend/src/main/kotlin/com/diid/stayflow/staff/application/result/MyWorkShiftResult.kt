package com.diid.stayflow.staff.application.result

import java.time.Instant

data class MyWorkShiftResult(
    val shift: WorkShiftContextResult?,
    val serverTime: Instant,
    val durationOptions: List<Int>,
    val customDuration: CustomShiftDurationResult? = null,
)
