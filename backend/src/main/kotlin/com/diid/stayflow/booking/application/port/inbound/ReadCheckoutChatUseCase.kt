package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.CheckoutChatResult
import java.time.Instant

/** Internal projection; caller must already authorize this stay. */
fun interface ReadCheckoutChatUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
        requestedAt: Instant,
    ): CheckoutChatResult?
}
