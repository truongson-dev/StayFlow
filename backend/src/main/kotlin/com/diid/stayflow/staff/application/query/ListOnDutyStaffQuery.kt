package com.diid.stayflow.staff.application.query

data class ListOnDutyStaffQuery(
    val accommodationId: String,
    val roleCode: String? = null,
    val page: Int = 0,
    val size: Int = 20,
)
