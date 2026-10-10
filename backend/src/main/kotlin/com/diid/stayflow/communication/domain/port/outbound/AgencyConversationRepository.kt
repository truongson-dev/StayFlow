package com.diid.stayflow.communication.domain.port.outbound

import com.diid.stayflow.communication.domain.model.AgencyMessage

interface AgencyConversationRepository {
    fun message(
        organizationId: String,
        id: String,
    ): AgencyMessage?

    fun replay(
        organizationId: String,
        membershipId: String,
        clientMessageId: String,
    ): AgencyMessage?

    /** Newest page first at the storage boundary; returned to the client in chronological order. */
    fun messages(
        organizationId: String,
        beforeId: String?,
        limit: Int,
    ): List<AgencyMessage>

    fun save(
        message: AgencyMessage,
        creating: Boolean,
    )

    fun unread(
        organizationId: String,
        membershipId: String,
    ): Long

    fun markRead(
        organizationId: String,
        membershipId: String,
        messageId: String,
    )
}
