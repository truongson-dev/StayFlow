package com.diid.stayflow.staff.application.result

data class StaffRosterResult(
    val id: String,
    val name: String,
    val roleCodes: Set<String>,
    val onDuty: Boolean,
)

data class StaffRosterPageResult(
    val items: List<StaffRosterResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
