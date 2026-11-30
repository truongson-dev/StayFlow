package com.diid.stayflow.agency.domain.service

import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization

/** Caller must lock the organization and re-read its roster before any membership mutation. */
class AgencyMembershipPolicy {
    fun requireAdministrator(
        organization: AgencyOrganization,
        actor: AgencyMembership,
    ) {
        organization.requireActive()
        if (actor.organizationId != organization.id || !actor.active || !actor.administrator) forbidden()
    }

    fun requireCanEndOrDemote(
        target: AgencyMembership,
        roster: List<AgencyMembership>,
    ) {
        if (!target.active) conflict("Membership has ended", "AGENCY_MEMBERSHIP_ENDED")
        if (target.administrator &&
            roster.none {
                it.id != target.id && it.organizationId == target.organizationId && it.active && it.administrator
            }
        ) {
            conflict("Transfer administration before removing the last administrator", "AGENCY_LAST_ADMINISTRATOR")
        }
    }
}
