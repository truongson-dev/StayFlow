package com.diid.stayflow.support.application.port.outbound

import com.diid.stayflow.support.domain.model.TicketSender

/** A Staff sender is resolved only within the ticket's hotel. */
data class SupportSenderRef(
    val sender: TicketSender,
    val accommodationId: String?,
)

/** Current profile, never a historical snapshot or a substitute hotel contact. */
data class SupportSenderContact(
    val name: String?,
    val email: String?,
    val phone: String?,
)

fun interface SupportSenders {
    fun contacts(senders: Set<SupportSenderRef>): Map<SupportSenderRef, SupportSenderContact>
}
