package com.diid.stayflow.support.domain.service

import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.model.TicketSender
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TrialRequest

/** Trial requests are a platform concern: only Agency and Admin identities take part. */
class TrialRequestPolicy {
    fun requirePlatform(sender: TicketSender) {
        if (sender.type !in setOf(TicketSenderType.AGENCY, TicketSenderType.ADMIN)) forbidden()
    }

    fun requireClaimant(sender: TicketSender) {
        if (sender.type != TicketSenderType.AGENCY) forbidden()
    }

    fun requireAdmin(sender: TicketSender) {
        if (sender.type != TicketSenderType.ADMIN) forbidden()
    }

    /** Defense-in-depth contact masking; Agency collection reads already exclude requests held by another Agency. */
    fun contactVisible(
        sender: TicketSender,
        request: TrialRequest,
    ) = when (sender.type) {
        TicketSenderType.ADMIN -> true
        TicketSenderType.AGENCY -> request.claimedByAgencyId == null || request.claimedByAgencyId == sender.id
        TicketSenderType.OWNER, TicketSenderType.STAFF -> false
    }

    /** Why a request was cancelled is internal to whoever handles it: the holding Agency and Admin, never the open pool. */
    fun cancelReasonVisible(
        sender: TicketSender,
        request: TrialRequest,
    ) = when (sender.type) {
        TicketSenderType.ADMIN -> true
        TicketSenderType.AGENCY -> request.claimedByAgencyId == sender.id
        TicketSenderType.OWNER, TicketSenderType.STAFF -> false
    }

    fun requireHandler(
        sender: TicketSender,
        request: TrialRequest,
    ) {
        val allowed =
            when (sender.type) {
                TicketSenderType.ADMIN -> true
                TicketSenderType.AGENCY -> request.claimedByAgencyId == sender.id
                TicketSenderType.OWNER, TicketSenderType.STAFF -> false
            }
        if (!allowed) forbidden()
    }
}
