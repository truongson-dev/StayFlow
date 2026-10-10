package com.diid.stayflow.property.application.port.inbound

/**
 * Internal reversed check-in: an OCCUPIED room goes back to READY (any other status is kept); joins the caller's
 * transaction and locks scope before room. False when the accommodation, the room or its READY status is missing.
 */
fun interface MarkRoomVacantUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean
}
