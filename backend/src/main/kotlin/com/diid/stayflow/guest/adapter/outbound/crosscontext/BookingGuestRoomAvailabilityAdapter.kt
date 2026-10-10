package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeAvailabilityFactsUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.guest.application.port.outbound.GuestRoomAvailability
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import java.time.LocalDate

class BookingGuestRoomAvailabilityAdapter(
    private val availability: ReadRoomTypeAvailabilityFactsUseCase,
) : GuestRoomAvailability {
    override fun counts(
        accommodationId: String,
        checkInDate: LocalDate,
        checkOutDate: LocalDate,
    ): Map<String, Int>? =
        try {
            availability.execute(accommodationId, checkInDate, checkOutDate)?.associate { it.roomTypeId to it.availableCount }
        } catch (_: BookingOperationException) {
            throw GuestOperationException("GUEST_UNAVAILABLE", GuestOperationFailureKind.UNAVAILABLE, "Room availability is unavailable")
        }
}
