package com.diid.stayflow.booking.domain.model

import java.time.Instant
import java.time.LocalDate

/** The parts of a booking the occupancy formulas of contract 08 §1 read. */
data class OccupancyBooking(
    val status: BookingStatus,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val cancelledAt: Instant?,
    val noShowAt: Instant?,
    val rooms: List<OccupancyRoom>,
)

/**
 * [pricedDates] is the row's per-date price; empty for a row priced before the breakdown existed. [roomId] is the
 * physical room the row holds now; a priced date's own room (a night slept before a room move) wins over it.
 */
data class OccupancyRoom(
    val status: BookingRoomStatus,
    val roomTotal: Long,
    val ratePlan: RatePlan = RatePlan.DAY,
    val pricedDates: List<PricedDate> = emptyList(),
    val roomId: String? = null,
)

/**
 * One business date; see [com.diid.stayflow.booking.domain.service.OccupancyCalculator] for each count. [roomNightsSold]
 * and [roomRevenueSold] are overnight stays only; HOUR stays are [dayUseSold] with [dayUseRevenue].
 */
data class OccupancyDay(
    val date: LocalDate,
    val roomNightsSold: Int,
    val roomRevenueSold: Long,
    val roomNightsConfirmed: Int,
    val roomRevenueConfirmed: Long,
    val arrivals: Int,
    val departures: Int,
    val cancellations: Int,
    val noShows: Int,
    val dayUseSold: Int,
    val dayUseRevenue: Long,
)
