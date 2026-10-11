package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.ReservationAccessResult

fun interface ReadReservationAccessUseCase {
    fun execute(reservationId: String): ReservationAccessResult?
}
