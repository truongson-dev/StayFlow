package com.diid.stayflow.support.application.port.outbound

import com.diid.stayflow.support.domain.model.TicketSender

data class SupportActor(
    val sender: TicketSender,
    val accommodationId: String?,
    val agencyOrganizationId: String? =
        if (sender.type ==
            com.diid.stayflow.support.domain.model.TicketSenderType.AGENCY
        ) {
            sender.id
        } else {
            null
        },
    val agencyAccommodationIds: Set<String>? = null,
    val agencyTrialRequestIds: Set<String>? = null,
) {
    /** Only for ownership checks, never used as a message author or audit actor. */
    val scopeSender get() = agencyOrganizationId?.let { sender.copy(id = it) } ?: sender
}

interface SupportIdentity {
    fun current(): SupportActor
}
