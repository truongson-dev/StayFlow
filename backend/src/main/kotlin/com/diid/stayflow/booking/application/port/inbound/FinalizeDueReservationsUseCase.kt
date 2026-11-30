package com.diid.stayflow.booking.application.port.inbound

fun interface FinalizeDueReservationsUseCase {
    fun execute(): Int
}
