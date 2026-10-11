package com.diid.stayflow.support.adapter.inbound.web.mapper

import com.diid.stayflow.support.adapter.inbound.web.response.SupportMessageResponse
import com.diid.stayflow.support.adapter.inbound.web.response.SupportOpenCountResponse
import com.diid.stayflow.support.adapter.inbound.web.response.SupportPageResponse
import com.diid.stayflow.support.adapter.inbound.web.response.SupportTicketResponse
import com.diid.stayflow.support.application.result.SupportMessageResult
import com.diid.stayflow.support.application.result.SupportOpenCountResult
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.application.result.SupportTicketResult

class SupportWebMapper {
    fun ticket(r: SupportTicketResult) =
        SupportTicketResponse(
            r.id,
            r.code,
            r.accommodationId,
            r.agencyId,
            r.senderType,
            r.senderId,
            r.category,
            r.content,
            r.status,
            r.handlingParty,
            r.createdAt,
            r.updatedAt,
            r.senderName,
            r.senderEmail,
            r.senderPhone,
        )

    fun message(r: SupportMessageResult) =
        SupportMessageResponse(r.id, r.ticketId, r.senderType, r.senderId, r.content, r.createdAt, r.senderName, r.internal)

    fun tickets(r: SupportPage<SupportTicketResult>) = SupportPageResponse(r.items.map(::ticket), r.page, r.size, r.hasNext)

    fun openCount(r: SupportOpenCountResult) = SupportOpenCountResponse(r.count)

    fun messages(r: SupportPage<SupportMessageResult>) = SupportPageResponse(r.items.map(::message), r.page, r.size, r.hasNext)
}
