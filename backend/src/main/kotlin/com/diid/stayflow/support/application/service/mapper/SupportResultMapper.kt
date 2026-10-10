package com.diid.stayflow.support.application.service.mapper

import com.diid.stayflow.support.application.port.outbound.SupportSenderContact
import com.diid.stayflow.support.application.result.SupportMessageResult
import com.diid.stayflow.support.application.result.SupportTicketResult
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage

fun SupportTicket.toResult(contact: SupportSenderContact? = null) =
    SupportTicketResult(
        id,
        code,
        accommodationId,
        agencyId,
        sender.type.name,
        sender.id,
        category.name,
        content,
        status.name,
        handlingParty.name,
        createdAt,
        updatedAt,
        contact?.name,
        contact?.email,
        contact?.phone,
    )

fun SupportTicketMessage.toResult(senderName: String? = null) =
    SupportMessageResult(id, ticketId, sender.type.name, sender.id, content, createdAt, senderName, visibility.internal)
