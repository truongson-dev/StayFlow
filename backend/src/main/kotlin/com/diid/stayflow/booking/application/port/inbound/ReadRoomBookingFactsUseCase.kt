package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.RoomBookingFactResult

/**
 * System read for the dashboard, night audit and Property's room status check (CI-07): per room holding a live booking
 * row today, its read-time business states (contract 03 §3) and the in-house bookings on it. Rooms without a claim are
 * absent. No actor.
 */
fun interface ReadRoomBookingFactsUseCase {
    fun execute(accommodationId: String): List<RoomBookingFactResult>
}
