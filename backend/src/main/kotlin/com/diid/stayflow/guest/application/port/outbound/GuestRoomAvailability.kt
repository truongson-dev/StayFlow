package com.diid.stayflow.guest.application.port.outbound

import java.time.LocalDate

/** Aggregate capacity only; null means the hotel's external PMS inventory cannot be read here. */
fun interface GuestRoomAvailability {
    fun counts(
        accommodationId: String,
        checkInDate: LocalDate,
        checkOutDate: LocalDate,
    ): Map<String, Int>?
}
