package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.response
import com.diid.stayflow.booking.application.port.inbound.ReadGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestGuestCheckoutUseCase
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The guest PWA asks to check out its own stay; only a Guest ACCESS JWT passes. */
@RestController
@RequestMapping("/api/booking/guest")
class GuestCheckoutController(
    private val request: RequestGuestCheckoutUseCase,
    private val read: ReadGuestCheckoutUseCase,
) {
    /** 204 until checkout starts for the stay, by the guest or by reception. */
    @GetMapping("/checkout-request")
    fun checkoutRequestStatus() = read.execute()?.let { ResponseEntity.ok(it.response()) } ?: ResponseEntity.noContent().build()

    @PostMapping("/checkout-request")
    fun checkoutRequest() = request.execute().response()
}
