package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReservationContextQuery
import com.diid.stayflow.booking.application.result.ReservationContextResult

fun interface ReadReservationContextUseCase {
    fun execute(query: ReservationContextQuery): ReservationContextResult
}
