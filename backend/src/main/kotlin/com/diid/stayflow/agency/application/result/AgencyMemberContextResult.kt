package com.diid.stayflow.agency.application.result

data class AgencyMemberContextResult(
    val membershipId: String,
    val organizationId: String,
    val administrator: Boolean,
    val active: Boolean,
    val accommodationIds: Set<String> = emptySet(),
    val trialRequestIds: Set<String> = emptySet(),
    val memberAccountIds: Set<String> = emptySet(),
    val role: String = if (administrator) "ADMINISTRATOR" else "CUSTOMER_CARE",
)
