package com.diid.stayflow.authorization.application.command

data class InitializeStaffAccessCommand(
    val accommodationId: String,
    val staffId: String,
    val roleCode: String,
    val expectedSnapshot: String,
)
