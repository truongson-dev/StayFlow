package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.RoomTypeOccupancyFactResult

/**
 * System read for reporting: room-nights sold and their room revenue on business dates `[from, to]`, per room type,
 * with the contract 08 §1 formulas of [ReadOccupancyFactsUseCase]. Room types without a sold night are absent. No actor.
 */
fun interface ReadRoomTypeOccupancyFactsUseCase {
    fun execute(query: OccupancyFactsQuery): List<RoomTypeOccupancyFactResult>
}
