package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReadRoomStayWindowsQuery
import com.diid.stayflow.booking.application.result.RoomStayWindowResult

/**
 * System port for Booking availability: every stay of the rooms whose access window overlaps `[from, to)`, with the
 * same overlap rule as registration. No actor or permission check; joins the caller's transaction.
 */
fun interface ReadRoomStayWindowsUseCase {
    fun execute(query: ReadRoomStayWindowsQuery): List<RoomStayWindowResult>
}
