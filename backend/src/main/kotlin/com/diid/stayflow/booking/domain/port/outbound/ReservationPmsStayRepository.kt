package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.ReservationPmsStay

interface ReservationPmsStayRepository {
    fun find(
        accommodationId: String,
        accountId: String,
        roomStayId: String,
        roomId: String,
    ): ReservationPmsStay?

    fun latest(
        accommodationId: String,
        roomId: String,
    ): ReservationPmsStay?

    fun forReservation(reservationId: String): List<ReservationPmsStay>

    fun save(stay: ReservationPmsStay): ReservationPmsStay
}
