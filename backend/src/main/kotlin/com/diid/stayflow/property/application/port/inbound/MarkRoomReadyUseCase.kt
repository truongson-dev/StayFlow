package com.diid.stayflow.property.application.port.inbound

/**
 * Internal checkout-cleaning operation; joins the caller's transaction and locks scope before room. Only a native
 * accommodation's DIRTY room turns READY; false when nothing was applied.
 */
fun interface MarkRoomReadyUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
        expectedGeneration: Long?,
    ): Boolean
}
