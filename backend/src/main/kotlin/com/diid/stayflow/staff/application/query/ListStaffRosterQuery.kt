package com.diid.stayflow.staff.application.query

data class ListStaffRosterQuery(
    val accommodationId: String,
    val name: String? = null,
    val roleCode: String? = null,
    val onDuty: Boolean? = null,
    val page: Int = 0,
    val size: Int = 20,
)
