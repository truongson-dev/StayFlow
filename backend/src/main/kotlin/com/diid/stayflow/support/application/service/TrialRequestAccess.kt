package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import com.diid.stayflow.support.domain.service.TrialRequestPolicy

class TrialRequestAccess(
    private val identity: SupportIdentity,
    private val requests: TrialRequestRepository,
    private val policy: TrialRequestPolicy,
    private val authorization: SupportAuthorization,
) {
    /** Resolves the caller, rejects hotel identities (the authorization port ignores them) and checks the platform permission. */
    fun actor(capability: SupportCapability): SupportActor {
        val actor = identity.current()
        policy.requirePlatform(actor.sender)
        authorization.require(actor, capability)
        return actor
    }

    /** Loads the request under a write lock so concurrent claims serialize on the row. */
    fun request(id: String): TrialRequest = requests.find(id, true) ?: missing("Trial request not found")

    fun claimant(actor: SupportActor) {
        policy.requireClaimant(actor.sender)
    }

    fun admin(actor: SupportActor) = policy.requireAdmin(actor.sender)

    fun handler(
        actor: SupportActor,
        request: TrialRequest,
    ) {
        policy.requireHandler(actor.scopeSender, request)
        if (actor.agencyTrialRequestIds != null && request.id !in actor.agencyTrialRequestIds) missing()
    }

    fun pagination(
        page: Int,
        size: Int,
    ) = paginationOffset(page, size)
}
