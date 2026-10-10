package com.diid.stayflow.booking.application.result

data class BookingAuditRoomResult(
    val roomId: String,
    val roomCode: String?,
)

data class BookingAuditLinksResult(
    val bookingId: String,
    val bookingCode: String,
    val rooms: List<BookingAuditRoomResult>,
)
