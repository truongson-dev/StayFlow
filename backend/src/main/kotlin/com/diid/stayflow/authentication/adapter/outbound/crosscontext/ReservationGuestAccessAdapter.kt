package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.GuestAccessRepository
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase

class ReservationGuestAccessAdapter(
    private val reservations: ReadReservationAccessUseCase,
    private val rooms: ReadRoomContextUseCase,
    private val accommodations: ReadAccommodationContextUseCase,
) : GuestAccessRepository {
    override fun find(
        reservationId: String,
        expectedAccommodationId: String?,
        lock: Boolean,
    ): GuestAccess? {
        val reservation = reservations.execute(reservationId) ?: return null
        val room = rooms.execute(reservation.roomId) ?: return null
        if (expectedAccommodationId != null && room.accommodationId != expectedAccommodationId) return null
        val accommodation = accommodations.execute(room.accommodationId) ?: return null
        return GuestAccess(
            Subject(SubjectType.GUEST, reservationId, room.accommodationId),
            reservation.expiresAt,
            room.isActive,
            accommodation.deletedAt == null && accommodation.status == "active",
            accommodation.name,
            room.code,
            reservation.startsAt,
            reservation.admittedAt,
            reservation.overstay,
            accommodation.native,
        )
    }
}
