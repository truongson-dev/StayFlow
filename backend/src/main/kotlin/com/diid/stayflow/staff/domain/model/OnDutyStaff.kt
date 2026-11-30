package com.diid.stayflow.staff.domain.model

import java.time.Instant

/** An active staff member with a shift running now; [shiftEndsAt] is when that shift is due to end. */
data class OnDutyStaff(
    val profile: StaffProfile,
    val shiftEndsAt: Instant,
)
