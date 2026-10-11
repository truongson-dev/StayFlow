package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.RoomTypeAvailabilityFact
import java.time.LocalDate

/** System read: sellable capacity per type for the planned stay, never room numbers or a hold. */
fun interface ReadRoomTypeAvailabilityFactsUseCase {
    /** Null for external PMS: StayFlow does not own its future inventory. */
    fun execute(
        accommodationId: String,
        checkInDate: LocalDate,
        checkOutDate: LocalDate,
    ): List<RoomTypeAvailabilityFact>?
}
