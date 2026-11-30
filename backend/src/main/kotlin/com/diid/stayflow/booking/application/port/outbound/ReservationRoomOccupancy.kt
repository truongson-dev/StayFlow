package com.diid.stayflow.booking.application.port.outbound

interface ReservationRoomOccupancy {
    fun accommodationId(roomId: String): String?

    fun occupy(
        accommodationId: String,
        roomId: String,
    ): Boolean
}
