package com.diid.stayflow.staff.domain.model

/** Active staff profile and its current shift presence; independent of network connectivity. */
data class StaffRosterMember(
    val id: String,
    val name: String,
    val onDuty: Boolean,
    val shiftStartedAt: java.time.Instant? = null,
    val shiftEndsAt: java.time.Instant? = null,
)
