package com.diid.stayflow.support.adapter.outbound.persistence.mapper

import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportMessageJpaEntity
import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportTicketJpaEntity
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportMessageAudience
import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TicketStatus

class SupportPersistenceMapper {
    fun ticket(row: SupportTicketJpaEntity) =
        SupportTicket.rehydrate(
            row.id,
            row.code,
            row.accommodationId,
            row.agencyId,
            TicketSender(TicketSenderType.valueOf(row.senderType), row.senderId),
            TicketCategory.valueOf(row.category),
            row.content,
            TicketStatus.valueOf(row.status),
            HandlingParty.valueOf(row.handlingParty),
            row.createdAt,
            row.updatedAt,
        )

    fun entity(ticket: SupportTicket) =
        SupportTicketJpaEntity(
            ticket.id,
            ticket.code,
            ticket.accommodationId,
            ticket.sender.type.name,
            ticket.sender.id,
            ticket.category.name,
            ticket.content,
            ticket.status.name,
            ticket.handlingParty.name,
            ticket.createdAt,
            ticket.updatedAt,
            ticket.agencyId,
        )

    fun message(row: SupportMessageJpaEntity) =
        SupportTicketMessage(
            row.id,
            row.ticketId,
            TicketSender(TicketSenderType.valueOf(row.senderType), row.senderId),
            row.content,
            row.createdAt,
            SupportMessageVisibility(
                SupportMessageAudience.valueOf(row.audience),
                row.agencyOrganizationId,
            ),
        )

    fun entity(message: SupportTicketMessage) =
        SupportMessageJpaEntity(
            message.id,
            message.ticketId,
            message.sender.type.name,
            message.sender.id,
            message.content,
            message.createdAt,
            message.visibility.audience.name,
            message.visibility.agencyOrganizationId,
        )
}
