package com.diid.stayflow.staff.application.command

data class CreateStaffCommand(
    val accommodationId: String,
    val email: String,
    val name: String,
    val phone: String?,
    val password: String,
    val roleCode: String,
    val challengeId: String? = null,
    val code: String? = null,
)
