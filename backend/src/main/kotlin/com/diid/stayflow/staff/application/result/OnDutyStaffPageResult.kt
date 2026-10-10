package com.diid.stayflow.staff.application.result

data class OnDutyStaffResult(
    val id: String,
    val name: String,
    val roleCodes: Set<String>,
)

data class OnDutyStaffPageResult(
    val items: List<OnDutyStaffResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
