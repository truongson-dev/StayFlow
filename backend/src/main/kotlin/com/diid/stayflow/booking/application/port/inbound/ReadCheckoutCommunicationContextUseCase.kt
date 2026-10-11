package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.CheckoutCommunicationContextResult

/** Communication checks the returned guest and receptionist before exposing any channel. */
fun interface ReadCheckoutCommunicationContextUseCase {
    fun execute(
        channelId: String,
        accommodationId: String,
    ): CheckoutCommunicationContextResult?
}
