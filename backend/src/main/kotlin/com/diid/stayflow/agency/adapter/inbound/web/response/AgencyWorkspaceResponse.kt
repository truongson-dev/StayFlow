package com.diid.stayflow.agency.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

data class AgencyWorkspaceResponse(
    val organizationId: String,
    val name: String,
    val currentMembershipId: String,
    val canManage: Boolean,
    val canAssign: Boolean,
    val members: List<AgencyMemberResponse>,
)

data class AgencyMemberResponse(
    val id: String,
    val accountId: String,
    val name: String,
    val email: String,
    val administrator: Boolean,
    val active: Boolean,
    val joinedAt: java.time.Instant,
    val role: String,
    val phone: String?,
    val updatedAt: java.time.Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val usesExistingLogin: Boolean? = null,
)
