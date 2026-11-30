package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.CheckoutConversation
import java.time.Instant

interface CheckoutConversations {
    fun find(
        accommodationId: String,
        reservationId: String,
        requestedAt: Instant,
    ): CheckoutConversation?

    fun findChannel(
        accommodationId: String,
        channelId: String,
    ): CheckoutConversation?

    fun insert(conversation: CheckoutConversation)
}
