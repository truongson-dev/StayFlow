package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase

class ReservationAnalyticAdapter(
    private val reservations: ReadReservationAccessUseCase,
) : AnalyticReservationAccess {
    override fun expiresAt(reservationId: String) = reservations.execute(reservationId)?.expiresAt
}
