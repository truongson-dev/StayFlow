package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.RoomFeesQuery

/**
 * System read for booking: what each room given up leaves on the folio. Money paid beyond every line that is not the
 * stay's own price is shared by room price over the given-up rooms and the rooms that stay; a room's share is kept.
 */
fun interface ReadRoomFeesUseCase {
    fun execute(query: RoomFeesQuery): Map<String, Long>
}
