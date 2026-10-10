package com.diid.stayflow.agency.adapter.inbound.web.response

import java.time.Instant

data class AgencyClientAssignmentResponse(
    val id: String,
    val membershipId: String,
    val accountId: String,
    val name: String,
    val responsibility: String,
    val startsAt: Instant,
)
