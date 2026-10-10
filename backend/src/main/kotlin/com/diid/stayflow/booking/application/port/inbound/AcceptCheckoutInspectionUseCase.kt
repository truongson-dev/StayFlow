package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.CheckoutResult

interface AcceptCheckoutInspectionUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): CheckoutResult
}
