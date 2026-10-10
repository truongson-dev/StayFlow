package com.diid.stayflow.support.domain.port.outbound

import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

interface SupportTicketRepository {
    fun inbox(
        scopes: Set<String>?,
        handlingParty: com.diid.stayflow.support.domain.model.HandlingParty?,
        offset: Int,
        limit: Int,
    ): List<SupportTicket>

    /** Tickets in [scopes] (every ticket when null) not yet COMPLETED, optionally only those [handlingParty] handles. */
    fun countOpen(
        scopes: Set<String>?,
        handlingParty: com.diid.stayflow.support.domain.model.HandlingParty?,
    ): Long

    fun find(
        id: String,
        lock: Boolean = false,
    ): SupportTicket?

    fun list(
        accommodationId: String,
        offset: Int,
        limit: Int,
    ): List<SupportTicket>

    /** Agency tickets newest first: those of [agencyId], or every Agency's when it is null. */
    fun listAgency(
        agencyId: String?,
        offset: Int,
        limit: Int,
    ): List<SupportTicket>

    /**
     * Locks the [prefix] numbering of hotel [scopeId]'s tickets, or of Agency [scopeId]'s own tickets when [agency] is
     * true, for the rest of the transaction and returns max + 1 of the numeric suffix after [prefix].
     */
    fun nextCodeSequence(
        scopeId: String,
        agency: Boolean,
        prefix: String,
    ): Int

    fun save(ticket: SupportTicket): SupportTicket

    fun messages(
        ticketId: String,
        offset: Int,
        limit: Int,
        visibility: SupportMessageVisibility = SupportMessageVisibility(),
    ): List<SupportTicketMessage>

    fun message(id: String): SupportTicketMessage?

    fun append(message: SupportTicketMessage): SupportTicketMessage
}
