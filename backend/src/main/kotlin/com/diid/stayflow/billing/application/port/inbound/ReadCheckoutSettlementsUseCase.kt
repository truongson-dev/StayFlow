package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.result.CheckoutSettlementsResult

/** Trusted read-only batch. Financial facts stay inside the calling backend context. */
fun interface ReadCheckoutSettlementsUseCase {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): CheckoutSettlementsResult
}
