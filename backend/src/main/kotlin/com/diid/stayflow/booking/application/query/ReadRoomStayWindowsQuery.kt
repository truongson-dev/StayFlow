package com.diid.stayflow.booking.application.query

import java.time.Instant

/** [roomIds] empty means every room of the accommodation. */
data class ReadRoomStayWindowsQuery(
    val accommodationId: String,
    val roomIds: Set<String>,
    val from: Instant,
    val to: Instant,
)
