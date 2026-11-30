package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.outbound.SupportAccommodation
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.application.port.outbound.SupportOwners
import com.diid.stayflow.support.application.port.outbound.SupportTicketFollowUpMail
import com.diid.stayflow.support.application.port.outbound.SupportTicketMail
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

/**
 * Who hears about a ticket, decided in one place. A hotel ticket's news reaches the party handling it now: the hotel's
 * Agency or Admin. Both get a console notice, and a new ticket, a hotel reply and a transfer also reach them by mail:
 * the Agency organization's contact email, or every active Admin's. The party that becomes the handler on a transfer,
 * either way, hears it by notice and by mail. The party handling a hotel ticket answers or moves it for the hotel's
 * Owner, who hears a public reply or a status change in the Console and by mail, never an internal note. An Agency's own
 * ticket reports Admin's replies and status changes back to that Agency the same way, and every active Admin hears by mail
 * when an Agency opens a ticket.
 * Everything runs in the caller's transaction; mail leaves after it commits and never fails it.
 */
class SupportTicketNotices(
    private val agency: SupportAgencyNotices,
    private val admin: SupportAdminNotices,
    private val owner: SupportOwnerNotices,
    private val agencies: SupportAgencies,
    private val admins: SupportAdmins,
    private val mail: SupportTicketMail,
    private val owners: SupportOwners,
    private val followUp: SupportTicketFollowUpMail,
) {
    /** A hotel ticket was opened; the party that now handles it is told. */
    fun opened(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) {
        when (ticket.handlingParty) {
            HandlingParty.AGENCY -> agency.ticketOpened(ticket, hotel)
            HandlingParty.ADMIN -> admin.ticketOpened(ticket, hotel)
        }
        mail.opened(ticket, hotel, handlers(ticket, hotel))
    }

    /** A hotel ticket changed hands; the party that now handles it is told, by mail too. */
    fun transferred(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) {
        when (ticket.handlingParty) {
            HandlingParty.AGENCY -> agency.ticketTransferred(ticket, hotel)
            HandlingParty.ADMIN -> admin.ticketTransferred(ticket, hotel)
        }
        mail.transferred(ticket, hotel, handlers(ticket, hotel))
    }

    /** The hotel wrote a public message; the party handling the ticket is told. */
    fun hotelReplied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
    ) {
        when (ticket.handlingParty) {
            HandlingParty.AGENCY -> agency.hotelReplied(ticket, hotel, message)
            HandlingParty.ADMIN -> admin.hotelReplied(ticket, hotel, message)
        }
        mail.replied(ticket, hotel, message, handlers(ticket, hotel))
    }

    /** The party handling a hotel ticket wrote a public message; the hotel's Owner is told in the Console. */
    fun handlerReplied(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
        message: SupportTicketMessage,
    ) {
        owner.handlerReplied(ticket, hotel, message)
        owners.contact(hotel.ownerId)?.let { followUp.handlerReplied(it, ticket, hotel.name, message) }
    }

    /** The party handling a hotel ticket accepted or completed it; the hotel's Owner is told in the Console. */
    fun hotelTicketStatusChanged(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ) {
        owner.statusChanged(ticket, hotel)
        owners.contact(hotel.ownerId)?.let { followUp.statusChanged(it, ticket, hotel.name) }
    }

    /** Admin wrote a public message on a ticket an Agency raised about itself. */
    fun adminReplied(
        ticket: SupportTicket,
        message: SupportTicketMessage,
    ) {
        agency.adminReplied(ticket, message)
        raisingAgency(ticket).forEach { followUp.handlerReplied(it, ticket, null, message) }
    }

    /** Admin accepted or completed a ticket an Agency raised about itself. */
    fun agencyTicketStatusChanged(ticket: SupportTicket) {
        agency.statusChanged(ticket)
        raisingAgency(ticket).forEach { followUp.statusChanged(it, ticket, null) }
    }

    /** An Agency raised a ticket about itself; every active Admin hears it in the Console and by mail. */
    fun agencyTicketOpened(
        ticket: SupportTicket,
        agencyName: String,
    ) {
        admin.agencyTicketOpened(ticket, agencyName)
        followUp.agencyTicketOpened(admins.activeContacts(), ticket, agencyName)
    }

    private fun raisingAgency(ticket: SupportTicket): List<SupportMailRecipient> =
        ticket.agencyId
            ?.let { agencies.contacts(setOf(it)) }
            .orEmpty()
            .map { SupportMailRecipient(it.name, it.email) }

    private fun handlers(
        ticket: SupportTicket,
        hotel: SupportAccommodation,
    ): List<SupportMailRecipient> =
        when (ticket.handlingParty) {
            HandlingParty.AGENCY -> {
                hotel.agencyId
                    ?.let { agencies.contacts(setOf(it)) }
                    .orEmpty()
                    .map { SupportMailRecipient(it.name, it.email) }
            }

            HandlingParty.ADMIN -> {
                admins.activeContacts()
            }
        }
}
