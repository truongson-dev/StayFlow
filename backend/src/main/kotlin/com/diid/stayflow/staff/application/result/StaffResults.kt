package com.diid.stayflow.staff.application.result

import java.time.Instant

data class StaffProfileResult(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    val usesExistingLogin: Boolean? = null,
)

data class StaffPageResult(
    val items: List<StaffProfileResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class StaffChallengeResult(
    val challengeId: String,
)

data class StaffActivityResult(
    val id: String,
    val accommodationId: String,
    val staffId: String,
    val workShiftId: String?,
    val action: String,
    val targetType: String,
    val targetId: String?,
    val details: Map<String, String>,
    val occurredAt: Instant,
)

data class StaffActivityPageResult(
    val items: List<StaffActivityResult>,
    val nextCursor: String?,
)
