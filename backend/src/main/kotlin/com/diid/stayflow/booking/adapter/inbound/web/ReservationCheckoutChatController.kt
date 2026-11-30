package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.checkoutChatResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckoutChatResponse
import com.diid.stayflow.booking.application.port.inbound.ManageCheckoutChatUseCase
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/booking/accommodations/{accommodationId}/reservations/{reservationId}/checkout-chat")
class ReservationCheckoutChatController(
    private val chat: ManageCheckoutChatUseCase,
) {
    @GetMapping
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ): ResponseEntity<CheckoutChatResponse> =
        chat.readReservation(accommodationId, reservationId)?.let { ResponseEntity.ok(it.checkoutChatResponse()) }
            ?: ResponseEntity.noContent().build()

    @PostMapping("/claim")
    fun claim(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ): CheckoutChatResponse = chat.claimReservation(accommodationId, reservationId).checkoutChatResponse()
}
