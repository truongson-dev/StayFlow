package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadStayReferencesUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyStayReferences
import com.diid.stayflow.property.application.port.outbound.StayCodes
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind

class StayReferencesAdapter(
    private val references: ReadStayReferencesUseCase,
) : PropertyStayReferences {
    override fun codes(
        accommodationId: String,
        bookingIds: Collection<String>,
        reservationIds: Collection<String>,
    ): StayCodes =
        try {
            references.execute(accommodationId, bookingIds, reservationIds).let { StayCodes(it.bookingCodes, it.stayCodes) }
        } catch (failure: BookingOperationException) {
            throw PropertyFailure(
                "PMS_NATIVE_MONEY_UNAVAILABLE",
                PropertyFailureKind.UNAVAILABLE,
                "Could not read the bookings StayFlow holds",
            )
        }
}
