package com.diid.stayflow.support.domain.service

import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType

class SupportAccessPolicy {
    fun requireRead(
        sender: TicketSender,
        actorAccommodationId: String?,
        accommodationId: String,
        ownerId: String,
        agencyId: String?,
    ) {
        val allowed =
            when (sender.type) {
                TicketSenderType.OWNER -> sender.id == ownerId
                TicketSenderType.STAFF -> actorAccommodationId == accommodationId
                TicketSenderType.AGENCY -> sender.id == agencyId
                TicketSenderType.ADMIN -> true
            }
        if (!allowed) missing()
    }

    /** Only the sending Agency and Admin see an Agency ticket; everyone else is told it does not exist. */
    fun requireAgencyTicketRead(
        sender: TicketSender,
        agencyId: String,
    ) {
        val allowed =
            when (sender.type) {
                TicketSenderType.AGENCY -> sender.id == agencyId
                TicketSenderType.ADMIN -> true
                TicketSenderType.OWNER, TicketSenderType.STAFF -> false
            }
        if (!allowed) missing()
    }

    fun requireHandler(
        sender: TicketSender,
        party: HandlingParty,
    ) {
        if ((party == HandlingParty.AGENCY && sender.type != TicketSenderType.AGENCY) ||
            (party == HandlingParty.ADMIN && sender.type != TicketSenderType.ADMIN)
        ) {
            forbidden()
        }
    }
}
