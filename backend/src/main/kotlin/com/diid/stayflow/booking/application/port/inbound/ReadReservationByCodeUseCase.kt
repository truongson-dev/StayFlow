package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReadReservationByCodeQuery
import com.diid.stayflow.booking.application.result.ReservationResult

fun interface ReadReservationByCodeUseCase {
    fun execute(query: ReadReservationByCodeQuery): ReservationResult
}
