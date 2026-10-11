package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingAccommodations
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import java.time.ZoneId

class PropertyBookingAccommodationsAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : BookingAccommodations {
    override fun read(accommodationId: String): BookingAccommodation =
        bookingContext {
            val mode = accommodations.execute(accommodationId)
            BookingAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}
