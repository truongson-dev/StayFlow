package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReadRoomStaysQuery
import com.diid.stayflow.booking.application.result.ReservationResult

fun interface ReadRoomStaysUseCase {
    fun execute(query: ReadRoomStaysQuery): List<ReservationResult>
}
