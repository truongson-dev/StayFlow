package com.diid.stayflow.staff.application.query

data class ReadStaffIdentityContextQuery(
    val accommodationId: String?,
    val staffId: String? = null,
    val email: String? = null,
    val lock: Boolean = false,
)
