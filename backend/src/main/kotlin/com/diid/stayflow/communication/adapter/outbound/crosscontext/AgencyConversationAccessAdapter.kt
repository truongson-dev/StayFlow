package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationMember
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire

class AgencyConversationAccessAdapter(
    private val identities: ReadCurrentIdentityUseCase,
    private val accounts: ReadActorContextUseCase,
    private val memberships: ReadAgencyMemberContextUseCase,
    private val members: ListAgencyMemberContextsUseCase,
    private val permissions: AuthorizeAdminActionUseCase,
) : AgencyConversationAccess {
    override fun current(
        write: Boolean,
        requireSend: Boolean,
    ): AgencyConversationMember {
        val actor =
            identities.execute() ?: throw CommunicationFailure(
                "AUTHENTICATION_REQUIRED",
                CommunicationFailureKind.UNAUTHENTICATED,
                "Authentication required",
            )
        return requireMember(actor.type, actor.id, actor.accommodationId, write, requireSend)
    }

    override fun readFor(actor: CommunicationActorInput) = requireMember(actor.kind, actor.id, actor.accommodationId, false, false)

    private fun requireMember(
        type: String,
        id: String,
        accommodationId: String?,
        write: Boolean,
        requireSend: Boolean,
    ): AgencyConversationMember {
        communicationRequire(
            type == "AGENCY" && accommodationId == null,
            CommunicationFailureKind.FORBIDDEN,
            "Agency membership required",
        )
        // Authentication locks the organization before the personal account, matching membership lifecycle writes.
        val account = accounts.execute(ReadActorContextQuery(type, id, null, lock = write))
        val member = memberships.execute(id)
        communicationRequire(
            account?.active == true && member?.active == true,
            CommunicationFailureKind.FORBIDDEN,
            "Active Agency membership required",
        )
        requirePermission(id, "admin.communication.read", write)
        if (requireSend) requirePermission(id, "admin.communication.send", write)
        return AgencyConversationMember(member!!.organizationId, member.membershipId, id, account!!.name ?: "Agency")
    }

    override fun requireMentions(
        organizationId: String,
        membershipIds: Set<String>,
    ) {
        if (membershipIds.isEmpty()) return
        val eligible =
            members
                .execute(setOf(organizationId))
                .filter { (accountId, member) ->
                    member.membershipId in membershipIds && member.active && allowed(accountId, "admin.communication.read", false)
                }.values
                .map { it.membershipId }
                .toSet()
        communicationRequire(
            eligible.containsAll(membershipIds),
            CommunicationFailureKind.INVALID_INPUT,
            "Mentioned members must have access to this conversation",
            "COMMUNICATION_MENTION_UNAVAILABLE",
        )
    }

    private fun requirePermission(
        accountId: String,
        code: String,
        lock: Boolean,
    ) {
        communicationRequire(
            allowed(accountId, code, lock),
            CommunicationFailureKind.FORBIDDEN,
            "Conversation permission required",
        )
    }

    private fun allowed(
        accountId: String,
        code: String,
        lock: Boolean,
    ) = permissions
        .execute(
            AuthorizeAdminActionQuery(AuthorizationActorContext("AGENCY", accountId, null), code, lock),
        ).allowed
}
