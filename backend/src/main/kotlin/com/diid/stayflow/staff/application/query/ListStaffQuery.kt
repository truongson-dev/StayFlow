package com.diid.stayflow.staff.application.query

data class ListStaffQuery(
    val accommodationId: String,
    val name: String? = null,
    val email: String? = null,
    val active: Boolean? = null,
    val page: Int = 0,
    val size: Int = 20,
)
