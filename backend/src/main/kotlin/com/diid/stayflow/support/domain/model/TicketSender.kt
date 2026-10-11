package com.diid.stayflow.support.domain.model

import com.diid.stayflow.support.domain.exception.invalid

enum class TicketSenderType {
    OWNER,
    STAFF,
    AGENCY,
    ADMIN,
}

data class TicketSender(
    val type: TicketSenderType,
    val id: String,
) {
    init {
        if (id.isBlank()) invalid("Sender identifier is required")
    }
}
