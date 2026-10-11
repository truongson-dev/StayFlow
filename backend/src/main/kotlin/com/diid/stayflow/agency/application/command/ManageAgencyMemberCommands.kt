package com.diid.stayflow.agency.application.command

import java.time.Instant

data class UpdateAgencyMemberCommand(
    val membershipId: String,
    val name: String,
    val email: String,
    val phone: String?,
    val expectedUpdatedAt: Instant,
)

data class ChangeAgencyMemberStatusCommand(
    val membershipId: String,
    val active: Boolean,
    val expectedUpdatedAt: Instant,
)
