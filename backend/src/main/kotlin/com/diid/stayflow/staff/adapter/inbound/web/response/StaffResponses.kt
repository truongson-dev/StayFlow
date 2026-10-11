package com.diid.stayflow.staff.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class StaffResponse(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val usesExistingLogin: Boolean? = null,
)

data class StaffPageResponse(
    val items: List<StaffResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class StaffChallengeResponse(
    val challengeId: String,
)

data class StaffActivityResponse(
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

data class StaffActivityPageResponse(
    val items: List<StaffActivityResponse>,
    val nextCursor: String?,
)

data class WorkShiftResponse(
    val id: String,
    val staffId: String,
    val accommodationId: String,
    val startedAt: Instant,
    val expectedEndAt: Instant,
    val endedAt: Instant?,
)

data class MyWorkShiftResponse(
    val shift: WorkShiftResponse?,
    val serverTime: Instant,
    val durationOptions: List<Int>,
    val customDuration: CustomShiftDurationResponse? = null,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class StaffFailureResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)

data class OnDutyStaffResponse(
    val id: String,
    val name: String,
    val roleCodes: Set<String>,
)

data class OnDutyStaffPageResponse(
    val items: List<OnDutyStaffResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class StaffRosterResponse(
    val id: String,
    val name: String,
    val roleCodes: Set<String>,
    val onDuty: Boolean,
)

data class StaffRosterPageResponse(
    val items: List<StaffRosterResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
