package com.diid.stayflow.booking.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class ReservationResponse(
    val id: String,
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
    val code: String,
)

data class ReservationQrResponse(
    val accessToken: String,
    val expiresAt: Instant,
    val guestUrl: String,
    val reservationId: String,
)

data class RegisteredReservationResponse(
    val reservation: ReservationResponse,
    val guestCredential: ReservationQrResponse,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ReservationErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
