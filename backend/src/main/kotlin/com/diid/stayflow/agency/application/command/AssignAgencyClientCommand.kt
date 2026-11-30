package com.diid.stayflow.agency.application.command

data class AssignAgencyClientCommand(
    val kind: String,
    val targetId: String,
    val responsibility: String,
    val membershipId: String?,
    val expectedAssignmentId: String?,
)
