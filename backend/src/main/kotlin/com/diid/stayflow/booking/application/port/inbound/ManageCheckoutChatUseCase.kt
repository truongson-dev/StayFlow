package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.CheckoutChatResult

interface ManageCheckoutChatUseCase {
    fun readReservation(
        accommodationId: String,
        reservationId: String,
    ): CheckoutChatResult?

    fun claimReservation(
        accommodationId: String,
        reservationId: String,
    ): CheckoutChatResult

    fun read(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
    ): CheckoutChatResult?

    fun claim(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
    ): CheckoutChatResult
}
