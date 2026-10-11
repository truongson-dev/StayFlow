package com.diid.stayflow.staff.domain.model

import java.time.Instant

/** A stretch a person was on shift: from its start to its real end, or to the planned end while it is still open. */
data class StaffShiftSpan(
    val staffId: String,
    val startedAt: Instant,
    val endsAt: Instant,
)
