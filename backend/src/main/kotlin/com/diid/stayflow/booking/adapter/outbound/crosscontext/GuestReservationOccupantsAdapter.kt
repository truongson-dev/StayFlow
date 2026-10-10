package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationOccupant
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.guest.application.port.inbound.ReadReservationOccupantsUseCase
import com.diid.stayflow.guest.application.query.ReservationOccupantsQuery

class GuestReservationOccupantsAdapter(
    private val reader: ReadReservationOccupantsUseCase,
) : ReservationOccupants {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
        includeNames: Boolean,
    ) = bookingContext {
        reader.execute(ReservationOccupantsQuery(accommodationId, reservationIds, includeNames)).map {
            ReservationOccupant(
                it.identityId,
                it.guestId,
                it.reservationId,
                AgeGroup.valueOf(it.ageGroup),
                it.isPrimary,
                it.fullName,
                it.erased,
            )
        }
    }
}
