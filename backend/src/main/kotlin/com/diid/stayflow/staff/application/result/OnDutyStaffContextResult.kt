package com.diid.stayflow.staff.application.result

import java.time.Instant

/** [expectedEndAt] is when the staff member's current shift is due to end. */
data class OnDutyStaffContextResult(
    val id: String,
    val name: String,
    val expectedEndAt: Instant,
)
