package com.diid.stayflow.booking.application.port.outbound

fun interface ReservationCodeGenerator {
    fun generate(): String
}
