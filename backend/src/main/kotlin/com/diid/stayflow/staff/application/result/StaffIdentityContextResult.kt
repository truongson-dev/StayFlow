package com.diid.stayflow.staff.application.result

data class StaffIdentityContextResult(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val active: Boolean,
    val phone: String? = null,
)
