package com.diid.stayflow.agency.application.result

import java.time.Instant

data class AgencyClientAssignmentResult(
    val id: String,
    val membershipId: String,
    val accountId: String,
    val name: String,
    val responsibility: String,
    val startsAt: Instant,
)
