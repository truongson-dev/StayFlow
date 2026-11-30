package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames

/**
 * Booking supplies the booking of each stay and its booker; Guest only the booker's full name, never the rest of the
 * profile (the desk's naming of a guest order, as Inventory reads it).
 */
class BookingGuestTaskNamesAdapter(
    private val bookings: ReadReservationBookingUseCase,
    private val guests: ReadGuestSummariesUseCase,
) : TaskGuestNames {
    override fun of(
        scope: String,
        reservationIds: Set<String>,
    ): Map<String, String> =
        taskContext {
            if (reservationIds.isEmpty()) return@taskContext emptyMap()
            val bookers = reservationIds.mapNotNull { id -> bookings.execute(scope, id)?.let { id to it.bookerGuestId } }.toMap()
            val names =
                guests
                    .execute(scope, bookers.values.toSet())
                    .filter { it.fullName.isNotBlank() }
                    .associate { it.id to it.fullName.trim() }
            bookers.mapNotNull { (stay, booker) -> names[booker]?.let { stay to it } }.toMap()
        }
}
