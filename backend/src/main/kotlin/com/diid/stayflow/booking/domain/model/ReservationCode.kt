package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

object ReservationCode {
    const val LENGTH = 8
    const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    private val format = Regex("[A-Z0-9]{8}")

    fun requireValid(value: String): String {
        if (!format.matches(value)) invalid("Reservation code must contain eight uppercase letters or digits", "RESERVATION_CODE_INVALID")
        return value
    }
}
