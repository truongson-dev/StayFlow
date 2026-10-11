package com.diid.stayflow.agency.domain.model

import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.invalid
import java.time.Instant

enum class AgencyMemberRole { ADMINISTRATOR, CONSULTANT, CUSTOMER_CARE }

/** Business membership is independent of login credentials and permission grants. */
class AgencyMembership(
    val id: String,
    val organizationId: String,
    val accountId: String,
    val administrator: Boolean,
    val joinedAt: Instant,
    val endedAt: Instant? = null,
    val role: AgencyMemberRole = if (administrator) AgencyMemberRole.ADMINISTRATOR else AgencyMemberRole.CUSTOMER_CARE,
) {
    val active get() = endedAt == null

    init {
        if (listOf(id, organizationId, accountId).any { it.isBlank() } || endedAt?.isBefore(joinedAt) == true ||
            administrator != (role == AgencyMemberRole.ADMINISTRATOR)
        ) {
            invalid("Invalid agency membership")
        }
    }

    fun changeRole(value: AgencyMemberRole): AgencyMembership {
        if (!active) conflict("Membership has ended", "AGENCY_MEMBERSHIP_ENDED")
        return AgencyMembership(id, organizationId, accountId, value == AgencyMemberRole.ADMINISTRATOR, joinedAt, role = value)
    }

    fun end(now: Instant): AgencyMembership {
        if (!active) return this
        if (now.isBefore(joinedAt)) invalid("Membership end precedes joining")
        return AgencyMembership(id, organizationId, accountId, administrator, joinedAt, now, role)
    }
}
