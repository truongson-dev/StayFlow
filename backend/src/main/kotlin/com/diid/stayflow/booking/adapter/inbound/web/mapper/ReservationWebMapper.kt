package com.diid.stayflow.booking.adapter.inbound.web.mapper

import com.diid.stayflow.booking.adapter.inbound.web.response.RegisteredReservationResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationQrResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationResponse
import com.diid.stayflow.booking.application.result.GuestCredentialResult
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.application.result.ReservationResult
import java.util.Base64

class ReservationWebMapper {
    fun response(result: RegisteredReservationResult) =
        RegisteredReservationResponse(response(result.reservation), response(result.guestCredential))

    fun response(result: ReservationResult) = ReservationResponse(result.id, result.roomId, result.expiresAt, result.startsAt, result.code)

    fun response(result: GuestCredentialResult) =
        ReservationQrResponse(result.accessToken, result.expiresAt, result.guestUrl, result.reservationId)
}
