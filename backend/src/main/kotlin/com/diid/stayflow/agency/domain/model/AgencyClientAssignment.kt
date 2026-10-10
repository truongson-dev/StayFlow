package com.diid.stayflow.agency.domain.model

import com.diid.stayflow.agency.domain.exception.invalid
import java.time.Instant

enum class AgencyResponsibility { CONSULTING, CUSTOMER_CARE }

enum class AgencyClientKind { ACCOMMODATION, TRIAL_REQUEST }

data class AgencyClientAssignment(
    val id: String,
    val organizationId: String,
    val membershipId: String,
    val kind: AgencyClientKind,
    val targetId: String,
    val responsibility: AgencyResponsibility,
    val assignedByMembershipId: String,
    val startsAt: Instant,
    val endsAt: Instant? = null,
) {
    init {
        if (listOf(id, organizationId, membershipId, targetId, assignedByMembershipId).any { it.isBlank() } ||
            endsAt?.isBefore(startsAt) == true
        ) {
            invalid("Invalid client assignment")
        }
    }

    fun end(now: Instant): AgencyClientAssignment {
        if (now.isBefore(startsAt)) invalid("Assignment end precedes its start")
        return if (endsAt == null) copy(endsAt = now) else this
    }
}
