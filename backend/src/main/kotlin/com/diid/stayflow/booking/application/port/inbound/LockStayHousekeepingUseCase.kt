package com.diid.stayflow.booking.application.port.inbound

/** Internal transaction participant. Acquire before any task lock; serialize with room move and checkout. */
fun interface LockStayHousekeepingUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    )
}
