package com.diid.stayflow.property.application.port.inbound

/** Internal checkout operation; joins the caller's transaction and locks scope before room. */
fun interface MarkRoomDirtyUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean
}
