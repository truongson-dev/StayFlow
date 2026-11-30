package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.ReservationPmsStay
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository

class InMemoryPmsStays : ReservationPmsStayRepository {
    val rows = linkedMapOf<String, ReservationPmsStay>()

    override fun find(
        accommodationId: String,
        accountId: String,
        roomStayId: String,
        roomId: String,
    ) = rows.values.singleOrNull {
        it.accommodationId ==
            accommodationId &&
            it.pmsAccountId == accountId &&
            it.pmsRoomStayId == roomStayId &&
            it.roomId == roomId
    }

    override fun latest(
        accommodationId: String,
        roomId: String,
    ) = rows.values
        .filter {
            it.accommodationId == accommodationId &&
                it.roomId == roomId
        }.maxByOrNull { it.updatedAt }

    override fun forReservation(reservationId: String) = rows.values.filter { it.reservationId == reservationId }

    override fun save(stay: ReservationPmsStay): ReservationPmsStay {
        rows[stay.id] = stay
        return stay
    }
}
