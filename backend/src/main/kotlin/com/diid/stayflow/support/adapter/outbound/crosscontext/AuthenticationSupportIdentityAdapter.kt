package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType

class AuthenticationSupportIdentityAdapter(
    private val current: ReadCurrentIdentityUseCase,
    private val contexts: ReadActorContextUseCase,
    private val memberships: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
) : SupportIdentity {
    override fun current(): SupportActor {
        val actor =
            current.execute()
                ?: throw SupportFailure("AUTHENTICATION_REQUIRED", SupportFailureKind.UNAUTHENTICATED, "Authentication required")
        val type = TicketSenderType.entries.find { it.name == actor.type } ?: forbidden()
        if (contexts.execute(ReadActorContextQuery(actor.type, actor.id, actor.accommodationId, true))?.active != true) forbidden()
        if (type == TicketSenderType.AGENCY) {
            val member = memberships.execute(actor.id)?.takeIf { it.active } ?: forbidden()
            return SupportActor(
                TicketSender(type, actor.id),
                null,
                member.organizationId,
                if (member.administrator) null else member.accommodationIds,
                if (member.administrator) null else member.trialRequestIds,
            )
        }
        return SupportActor(TicketSender(type, actor.id), actor.accommodationId)
    }
}
