package com.diid.stayflow.booking.application.port.outbound

interface ReservationActivationFailures {
    fun report(
        reservationId: String,
        failure: Exception,
    )
}
