package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.application.command.CommunicationActorInput

data class AgencyConversationMember(
    val organizationId: String,
    val membershipId: String,
    val accountId: String,
    val name: String,
)

interface AgencyConversationAccess {
    /** Write operations lock the current organization/account before checking current membership and grants. */
    fun current(
        write: Boolean,
        requireSend: Boolean = write,
    ): AgencyConversationMember

    /** Resolves live membership and read grants without relying on a request thread. */
    fun readFor(actor: CommunicationActorInput): AgencyConversationMember

    fun requireMentions(
        organizationId: String,
        membershipIds: Set<String>,
    )
}
