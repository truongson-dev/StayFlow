package com.diid.stayflow.task.domain.model

import java.time.Instant

data class TaskActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

data class TaskStaffAccess(
    val roles: Set<String>,
    val permissions: Set<String>,
)

/** [shiftEndsAt] is when the on-duty staff member's current shift is due to end. */
data class TaskStaff(
    val id: String,
    val name: String,
    val shiftEndsAt: Instant? = null,
)

data class TaskAccommodation(
    val id: String,
    val ownerId: String,
    val active: Boolean,
)

/** [code] is the room number staff read, such as 107. */
data class TaskRoom(
    val id: String,
    val accommodationId: String,
    val active: Boolean,
    val code: String,
    val statusGeneration: Long = 0,
)

data class TaskReservation(
    val roomId: String,
    val expiresAt: Instant,
)
