package com.diid.stayflow.booking.application.port.inbound

/** A payment reached a HOLD booking. False when the hold has already expired, so the payment must be refused. */
fun interface ConfirmPaidHoldUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): Boolean
}
