package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.BookingRoom

/** The deposit a booking is asked for: a percent of each room's own room price, services excluded. */
object DepositTarget {
    private const val HALF = 50L
    private const val WHOLE = 100L

    /** Rounded per room, half up, so the total is the sum of what each room is asked for. */
    fun of(
        rooms: List<BookingRoom>,
        percent: Int,
    ): Long = rooms.sumOf { (it.roomTotal * percent + HALF) / WHOLE }
}
