package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.agency.domain.service.AgencyMembershipPolicy

/** Caller owns the transaction; the organization stays locked through the entire mutation. */
class AgencyTeamAccess(
    private val identity: AgencyIdentity,
    private val workspace: AgencyWorkspaceRepository,
    private val permissions: AgencyAuthorization,
    private val credentials: com.diid.stayflow.agency.application.port.outbound.AgencyCredentials,
) {
    fun manage(
        email: String? = null,
        membershipId: String? = null,
    ) = identity.current(lock = false).let { actor ->
        if (actor.type != "AGENCY") forbidden()
        val previous = workspace.currentMembership(actor.id) ?: forbidden()
        AgencyMembershipPolicy().requireAdministrator(workspace.organization(previous.organizationId) ?: forbidden(), previous)
        val target =
            membershipId?.let { id ->
                workspace.roster(previous.organizationId).find { it.id == id && it.active }
            }
        credentials.prepareLocks(listOfNotNull(actor.id, target?.accountId), listOfNotNull(email))
        identity.current()
        val organization = workspace.organization(previous.organizationId, true) ?: forbidden()
        val current = workspace.currentMembership(actor.id) ?: forbidden()
        AgencyMembershipPolicy().requireAdministrator(organization, current)
        permissions.require(actor, AgencyCapability.MANAGE_MEMBERS)
        if (membershipId != null && (
                target == null ||
                    workspace.roster(organization.id).none { it.id == target.id && it.accountId == target.accountId && it.active }
            )
        ) {
            missing()
        }
        actor to organization
    }
}
