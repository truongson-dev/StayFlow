package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAccommodations
import com.diid.stayflow.support.application.port.outbound.SupportActor
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportSenderRef
import com.diid.stayflow.support.application.port.outbound.SupportSenders
import com.diid.stayflow.support.application.port.outbound.SupportSubscription
import com.diid.stayflow.support.application.result.SupportMessageResult
import com.diid.stayflow.support.application.result.SupportTicketResult
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportMessageAudience
import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import com.diid.stayflow.support.domain.service.SupportAccessPolicy

class SupportAccess(
    private val identity: SupportIdentity,
    private val properties: SupportAccommodations,
    private val tickets: SupportTicketRepository,
    private val policy: SupportAccessPolicy,
    private val authorization: SupportAuthorization,
    private val senders: SupportSenders,
    private val subscription: SupportSubscription,
) {
    fun scope(id: String): Pair<SupportActor, SupportAccommodation> {
        val actor = identity.current()
        permission(actor, SupportCapability.READ)
        val property = properties.read(id, true) ?: missing()
        if (property.deleted) missing()
        policy.requireRead(actor.scopeSender, actor.accommodationId, property.id, property.ownerId, property.agencyId)
        if (actor.agencyAccommodationIds != null && property.id !in actor.agencyAccommodationIds) missing()
        requirePlanForStaff(actor, property.id)
        return actor to property
    }

    /**
     * The hotels whose tickets [actor] may list: every ticket (null) for Admin, the hotels of its Agency (within the
     * ones the Agency member may serve) for an Agency, the hotels it owns for an Owner and its own hotel for staff.
     */
    fun inboxScopes(actor: SupportActor): Set<String>? =
        when (actor.sender.type) {
            TicketSenderType.ADMIN -> {
                null
            }

            TicketSenderType.AGENCY -> {
                properties.ownedIds(null, actor.agencyOrganizationId).let { ids ->
                    actor.agencyAccommodationIds?.let(ids::intersect) ?: ids
                }
            }

            TicketSenderType.OWNER -> {
                properties.ownedIds(actor.sender.id, null)
            }

            TicketSenderType.STAFF -> {
                val accommodationId = requireNotNull(actor.accommodationId)
                requirePlanForStaff(actor, accommodationId)
                setOf(accommodationId)
            }
        }

    /** A Staff of a hotel without a usable plan is refused; an Owner keeps support to ask about renewing. */
    private fun requirePlanForStaff(
        actor: SupportActor,
        accommodationId: String,
    ) {
        if (actor.sender.type == TicketSenderType.STAFF) subscription.requireAssigned(accommodationId)
    }

    /** The optional `handlingParty` filter of an inbox request. */
    fun handlingParty(value: String?): HandlingParty? =
        value?.let { name -> HandlingParty.entries.find { it.name == name } ?: invalid("Unknown handling party") }

    /** The hotel of a ticket already resolved through [scope]. */
    fun accommodation(id: String): SupportAccommodation = properties.read(id) ?: missing()

    fun ticket(
        scope: String,
        id: String,
    ): SupportTicket =
        (tickets.find(id, true) ?: missing()).also {
            if (it.accommodationId != scope) missing()
        }

    /** Resolves a hotel ticket under [accommodationId], or an Agency ticket when it is null. */
    fun resolve(
        accommodationId: String?,
        id: String,
    ): Pair<SupportActor, SupportTicket> =
        if (accommodationId == null) {
            agencyTicket(id)
        } else {
            scope(accommodationId).first to ticket(accommodationId, id)
        }

    /** The sending Agency needs no platform permission to follow its own ticket; Admin still needs ticket read. */
    fun agencyTicket(id: String): Pair<SupportActor, SupportTicket> {
        val actor = identity.current()
        if (actor.sender.type == TicketSenderType.ADMIN) permission(actor, SupportCapability.READ)
        val ticket = tickets.find(id, true) ?: missing()
        policy.requireAgencyTicketRead(actor.scopeSender, ticket.agencyId ?: missing())
        return actor to ticket
    }

    /** The current actor, who must be an Agency; any active Agency may raise tickets without a platform permission. */
    fun agency(): SupportActor = identity.current().also { if (it.sender.type != TicketSenderType.AGENCY) forbidden() }

    /** Whose Agency tickets the current actor may list: an Agency its own, Admin every Agency's (null). */
    fun agencyTicketsOf(): String? {
        val actor = identity.current()
        return when (actor.sender.type) {
            TicketSenderType.AGENCY -> actor.agencyOrganizationId ?: forbidden()
            TicketSenderType.ADMIN -> null.also { permission(actor, SupportCapability.READ) }
            TicketSenderType.OWNER, TicketSenderType.STAFF -> forbidden()
        }
    }

    fun permission(
        actor: SupportActor,
        capability: SupportCapability,
    ) = authorization.require(actor, capability)

    fun handler(
        actor: SupportActor,
        ticket: SupportTicket,
        capability: SupportCapability = SupportCapability.REPLY,
    ) {
        permission(actor, capability)
        policy.requireHandler(actor.sender, ticket.handlingParty)
    }

    /** R7-20: tickets as results naming who opened each one. */
    fun results(rows: List<SupportTicket>): List<SupportTicketResult> {
        val contacts = senders.contacts(rows.map { SupportSenderRef(it.sender, it.accommodationId) }.toSet())
        return rows.map { it.toResult(contacts[SupportSenderRef(it.sender, it.accommodationId)]) }
    }

    fun result(ticket: SupportTicket): SupportTicketResult = results(listOf(ticket)).single()

    /** R7-20: messages of [ticket] as results naming their authors; a Staff author is known within the ticket's hotel. */
    fun results(
        ticket: SupportTicket,
        rows: List<SupportTicketMessage>,
    ): List<SupportMessageResult> {
        val contacts = senders.contacts(rows.map { SupportSenderRef(it.sender, ticket.accommodationId) }.toSet())
        return rows.map { it.toResult(contacts[SupportSenderRef(it.sender, ticket.accommodationId)]?.name) }
    }

    /** Scope is derived from the authenticated member, never supplied by a client. */
    fun messageVisibility(
        actor: SupportActor,
        internal: Boolean,
    ): SupportMessageVisibility {
        if (!internal) return SupportMessageVisibility()
        permission(actor, SupportCapability.READ)
        return when (actor.sender.type) {
            TicketSenderType.ADMIN -> SupportMessageVisibility(SupportMessageAudience.ADMIN)
            TicketSenderType.AGENCY -> SupportMessageVisibility(SupportMessageAudience.AGENCY, actor.agencyOrganizationId ?: forbidden())
            else -> forbidden()
        }
    }

    fun message(
        actor: SupportActor,
        ticket: SupportTicket,
        id: String,
    ): SupportTicketMessage {
        val message = tickets.message(id) ?: missing()
        if (message.ticketId != ticket.id) missing()
        if (message.visibility.internal) {
            if (actor.sender.type != TicketSenderType.ADMIN && actor.sender.type != TicketSenderType.AGENCY) missing()
            if (message.visibility != messageVisibility(actor, true)) missing()
        }
        return message
    }

    fun pagination(
        page: Int,
        size: Int,
    ) = paginationOffset(page, size)
}
