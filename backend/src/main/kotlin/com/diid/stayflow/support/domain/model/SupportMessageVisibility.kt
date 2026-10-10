package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.invalid

enum class SupportMessageAudience { PUBLIC, ADMIN, AGENCY }

/** Internal notes retain their organization even after the ticket's hotel changes Agency. */
data class SupportMessageVisibility(
    val audience: SupportMessageAudience = SupportMessageAudience.PUBLIC,
    val agencyOrganizationId: String? = null,
) {
    init {
        if (audience == SupportMessageAudience.AGENCY) {
            if (agencyOrganizationId.isNullOrBlank()) invalid("An Agency note needs its organization")
        } else if (agencyOrganizationId != null) {
            invalid("Only Agency notes belong to an organization")
        }
    }

    val internal: Boolean get() = audience != SupportMessageAudience.PUBLIC

    fun requireAuthor(sender: TicketSender) {
        when (audience) {
            SupportMessageAudience.PUBLIC -> Unit
            SupportMessageAudience.ADMIN -> if (sender.type != TicketSenderType.ADMIN) invalid("Admin note author required")
            SupportMessageAudience.AGENCY -> if (sender.type != TicketSenderType.AGENCY) invalid("Agency note author required")
        }
    }
}
