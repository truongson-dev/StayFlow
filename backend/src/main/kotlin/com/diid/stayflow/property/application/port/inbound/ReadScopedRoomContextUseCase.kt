package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.result.RoomContextResult

/** Internal scoped facts, including inactive rooms; the consuming domain decides lifecycle eligibility. */
interface ReadScopedRoomContextUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
        lock: Boolean = false,
    ): RoomContextResult?
}
