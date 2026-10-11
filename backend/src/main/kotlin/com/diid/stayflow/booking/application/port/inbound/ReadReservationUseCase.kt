package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReadReservationQuery
import com.diid.stayflow.booking.application.result.ReservationResult

fun interface ReadReservationUseCase {
    fun execute(query: ReadReservationQuery): ReservationResult
}
