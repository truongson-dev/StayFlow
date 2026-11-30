package com.diid.stayflow.booking.application.port.inbound

import java.time.Instant

fun interface HasActiveRoomReservationUseCase {
    fun execute(
        roomId: String,
        now: Instant,
    ): Boolean
}
