package com.diid.stayflow.booking.adapter.outbound.security

import com.diid.stayflow.booking.application.port.outbound.ReservationCodeGenerator
import com.diid.stayflow.booking.domain.model.ReservationCode
import java.security.SecureRandom

class SecureReservationCodeGenerator : ReservationCodeGenerator {
    private val random = SecureRandom()

    override fun generate() =
        buildString {
            repeat(ReservationCode.LENGTH) { append(ReservationCode.ALPHABET[random.nextInt(ReservationCode.ALPHABET.length)]) }
        }
}
