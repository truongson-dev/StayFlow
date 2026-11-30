package com.diid.stayflow.agency.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.outbound.AgencyActor
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery

class AuthenticationAgencyIdentityAdapter(
    private val current: ReadCurrentIdentityUseCase,
    private val contexts: ReadActorContextUseCase,
) : AgencyIdentity {
    override fun current(lock: Boolean): AgencyActor {
        val actor =
            current.execute()
                ?: throw AgencyFailure("AUTHENTICATION_REQUIRED", AgencyFailureKind.UNAUTHENTICATED, "Authentication required")
        if (actor.type !in setOf("AGENCY", "ADMIN") || actor.accommodationId != null) forbidden()
        if (contexts.execute(ReadActorContextQuery(actor.type, actor.id, null, lock))?.active != true) forbidden()
        return AgencyActor(actor.type, actor.id)
    }
}
