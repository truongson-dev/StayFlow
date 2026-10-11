package com.diid.stayflow.property.application.port.inbound

/** Internal capacity facts. The consuming application owns access checks. */
fun interface ReadActiveRoomCountUseCase {
    fun execute(accommodationId: String): Int
}
