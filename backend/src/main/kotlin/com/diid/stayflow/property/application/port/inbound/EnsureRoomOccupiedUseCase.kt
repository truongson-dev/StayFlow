package com.diid.stayflow.property.application.port.inbound

/** Internal authorized stay operation: transition READY, or confirm existing OCCUPIED, in the caller transaction. */
interface EnsureRoomOccupiedUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
    ): Boolean
}
