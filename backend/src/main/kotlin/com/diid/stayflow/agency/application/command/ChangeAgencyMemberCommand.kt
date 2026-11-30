package com.diid.stayflow.agency.application.command

/** Target IDs are always resolved inside the current actor's organization. */
data class ChangeAgencyMemberCommand(
    val membershipId: String,
    val action: String,
    val expectedRole: String? = null,
)
