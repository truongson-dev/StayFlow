package com.diid.stayflow.agency.application.result

import java.time.Instant

data class AgencyWorkspaceResult(
    val organizationId: String,
    val name: String,
    val currentMembershipId: String,
    val canManage: Boolean,
    val canAssign: Boolean,
    val members: List<AgencyMemberResult>,
)

data class AgencyMemberResult(
    val id: String,
    val accountId: String,
    val name: String,
    val email: String,
    val administrator: Boolean,
    val active: Boolean,
    val joinedAt: Instant,
    val role: String,
    val phone: String?,
    val updatedAt: Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    val usesExistingLogin: Boolean? = null,
)
