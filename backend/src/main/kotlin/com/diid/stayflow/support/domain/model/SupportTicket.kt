package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.exception.invalid
import java.time.Instant

/** A hotel ticket has [accommodationId]; an Agency ticket has [agencyId] instead and is always handled by Admin. */
class SupportTicket private constructor(
    val id: String,
    val code: String,
    val accommodationId: String?,
    val agencyId: String?,
    val sender: TicketSender,
    val category: TicketCategory,
    val content: String,
    val status: TicketStatus,
    val handlingParty: HandlingParty,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || code.isBlank() || content.isBlank()) invalid("Ticket identifiers and content are required")
        when (sender.type) {
            TicketSenderType.OWNER, TicketSenderType.STAFF -> {
                if (accommodationId.isNullOrBlank() || agencyId != null) invalid("A hotel ticket belongs to exactly one hotel")
                if (category !in TicketCategory.HOTEL) invalid("Unknown ticket category")
            }

            TicketSenderType.AGENCY -> {
                if (accommodationId != null || agencyId.isNullOrBlank()) invalid("An Agency ticket belongs to its sending Agency")
                if (category !in TicketCategory.AGENCY) invalid("Unknown ticket category")
                if (handlingParty != HandlingParty.ADMIN) invalid("An Agency ticket is handled by Admin")
            }

            TicketSenderType.ADMIN -> {
                invalid("Only owners, staff and agencies create tickets")
            }
        }
    }

    val raisedByAgency get() = agencyId != null

    /** True when [actor] speaks for the side that raised the ticket rather than the side handling it. */
    fun isRequesterSide(
        actor: TicketSender,
        actorAgencyId: String? = if (actor.type == TicketSenderType.AGENCY) actor.id else null,
    ) = if (raisedByAgency) {
        actor.type == TicketSenderType.AGENCY && actorAgencyId == agencyId
    } else {
        actor.type == TicketSenderType.OWNER || actor.type == TicketSenderType.STAFF
    }

    fun accept(now: Instant): SupportTicket {
        if (status != TicketStatus.OPEN) conflict("Only an open ticket can be accepted", "SUPPORT_TICKET_NOT_OPEN")
        return copy(status = TicketStatus.ACCEPTED, now = now)
    }

    fun complete(now: Instant): SupportTicket {
        if (status != TicketStatus.ACCEPTED) conflict("Only an accepted ticket can be completed", "SUPPORT_TICKET_NOT_ACCEPTED")
        return copy(status = TicketStatus.COMPLETED, now = now)
    }

    fun transfer(
        party: HandlingParty,
        now: Instant,
    ): SupportTicket {
        if (raisedByAgency) conflict("An Agency ticket stays with Admin", "SUPPORT_TICKET_NOT_TRANSFERABLE")
        if (status == TicketStatus.COMPLETED) conflict("A completed ticket cannot be transferred", "SUPPORT_TICKET_COMPLETED")
        if (party == handlingParty) conflict("Ticket is already handled by this party", "SUPPORT_TICKET_SAME_PARTY")
        return copy(party = party, now = now)
    }

    private fun copy(
        status: TicketStatus = this.status,
        party: HandlingParty = handlingParty,
        now: Instant,
    ) = SupportTicket(id, code, accommodationId, agencyId, sender, category, content, status, party, createdAt, now)

    companion object {
        fun open(
            id: String,
            code: String,
            accommodationId: String,
            sender: TicketSender,
            category: TicketCategory,
            content: String,
            handlingParty: HandlingParty,
            now: Instant,
        ) = SupportTicket(id, code, accommodationId, null, sender, category, content.trim(), TicketStatus.OPEN, handlingParty, now, now)

        /** An Agency raises a ticket about itself, not about a hotel, so Admin is the only handler. */
        fun openByAgency(
            id: String,
            code: String,
            agencyId: String,
            category: TicketCategory,
            content: String,
            now: Instant,
            accountId: String = agencyId,
        ) = SupportTicket(
            id,
            code,
            null,
            agencyId,
            TicketSender(TicketSenderType.AGENCY, accountId),
            category,
            content.trim(),
            TicketStatus.OPEN,
            HandlingParty.ADMIN,
            now,
            now,
        )

        internal fun rehydrate(
            id: String,
            code: String,
            accommodationId: String?,
            agencyId: String?,
            sender: TicketSender,
            category: TicketCategory,
            content: String,
            status: TicketStatus,
            handlingParty: HandlingParty,
            createdAt: Instant,
            updatedAt: Instant,
        ) = SupportTicket(id, code, accommodationId, agencyId, sender, category, content, status, handlingParty, createdAt, updatedAt)
    }
}
