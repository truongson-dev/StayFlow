package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.ReservationRevenueAccountsQuery
import com.diid.stayflow.booking.application.result.ReservationRevenueAccountResult

/** Tenant-scoped system projection; no Booking is created or synthesized for a walk-in. */
fun interface ReadReservationRevenueAccountsUseCase {
    fun execute(query: ReservationRevenueAccountsQuery): List<ReservationRevenueAccountResult>
}
