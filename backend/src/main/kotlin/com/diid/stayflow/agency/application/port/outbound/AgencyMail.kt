package com.diid.stayflow.agency.application.port.outbound

import com.diid.stayflow.agency.domain.model.AgencyMemberRole

/** Who an Agency mail is addressed to; never logged. */
data class AgencyMailContact(
    val name: String,
    val email: String,
)

/**
 * Notices about Agency accounts. The production adapter queues each mail until the caller's transaction commits, so a
 * rolled-back change tells nobody. Mail never carries a password.
 */
interface AgencyMail {
    /** A new Agency or Agency member account was opened; [role] is the member's role, null for the Agency's first administrator. */
    fun accountCreated(
        to: AgencyMailContact,
        organization: String,
        role: AgencyMemberRole?,
        usesExistingLogin: Boolean,
    )

    /** An Admin disabled or re-enabled the whole Agency; every person in [to] loses or regains sign-in. */
    fun organizationStatusChanged(
        to: List<AgencyMailContact>,
        organization: String,
        active: Boolean,
    )

    /** An Agency administrator disabled or re-enabled one member. */
    fun memberStatusChanged(
        to: AgencyMailContact,
        organization: String,
        active: Boolean,
    )
}
