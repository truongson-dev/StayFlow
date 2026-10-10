package com.diid.stayflow.staff.application.command

data class UpdateStaffProfileCommand(
    val accommodationId: String,
    val staffId: String,
    val name: String,
    val email: String,
    val phone: String?,
)
