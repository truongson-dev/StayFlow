package com.diid.stayflow.staff.application.command

data class ChangeStaffStatusCommand(
    val accommodationId: String,
    val staffId: String,
    val active: Boolean,
)
