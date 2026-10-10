package com.diid.stayflow.booking.application.port.outbound

import java.time.LocalTime

/** The hotel's configured DAY arrival/departure times; no pricing or reservation is involved. */
data class BookingStayTimes(
    val checkIn: LocalTime,
    val checkOut: LocalTime,
)

fun interface BookingStaySchedule {
    fun read(accommodationId: String): BookingStayTimes
}
