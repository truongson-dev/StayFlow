package com.diid.stayflow.agency.adapter.inbound.web.request

data class AssignAgencyClientRequest(
    val kind: String,
    val targetId: String,
    val responsibility: String,
    val membershipId: String?,
    val expectedAssignmentId: String?,
)
