package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.model.OccupancyDay
import com.diid.stayflow.booking.domain.model.OccupancyRoom
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Contract 08 §1, per business date `d` of the accommodation:
 * - a sold row (`IN_HOUSE` / `CHECKED_OUT`) earns on the dates of [OccupancyCalculator.soldRevenue], the dates the
 *   room revenue report recognizes it on;
 * - *rooms sold* on `d` are the distinct physical rooms with a DAY or OVERNIGHT night sold on `d` (the priced date's
 *   room, else the row's), so a room resold after an early departure counts once and occupancy stays ≤ 100%; their
 *   priced amounts are the overnight room revenue (B75);
 * - an HOUR row is day use, as OPERA's day-use rooms are kept out of rooms sold: one day-use stay on its first
 *   revenue date and its revenue as day-use revenue, never a room-night;
 * - *confirmed* counts `PENDING` rows of `CONFIRMED` bookings per row on `date(check_in) ≤ d < date(check_out)`
 *   (or their priced dates), `room_total / nights` per night with the remainder on the last (the "expected" view
 *   adds both);
 * - *arrivals* / *departures* count bookings `CONFIRMED`, `CHECKED_IN` or `CHECKED_OUT` on the date of their actual
 *   check-in / check-out, else the scheduled one;
 * - *cancellations* count `CANCELLED` bookings (held ones expiring included) by `cancelled_at`; *noShows* by `no_show_at`.
 */
object OccupancyCalculator {
    private val SOLD = setOf(BookingRoomStatus.IN_HOUSE, BookingRoomStatus.CHECKED_OUT)

    /**
     * B38 room revenue of a sold row (`IN_HOUSE` / `CHECKED_OUT`) per stay date, every rate plan included: the dates
     * pricing charged it on (an HOUR stay on its check-in date, as day-use revenue still is rooms revenue under
     * USALI), else `room_total` spread over the booking's calendar nights (at least one, the remainder on the last).
     * Rows that were not sold have none.
     */
    fun soldRevenue(
        booking: OccupancyBooking,
        room: OccupancyRoom,
        accommodation: BookingAccommodation,
    ): List<PricedDate> {
        if (room.status !in SOLD) return emptyList()
        if (room.pricedDates.isNotEmpty()) return room.pricedDates
        val first = accommodation.dateOf(booking.checkInAt)
        val nights = maxOf(1L, ChronoUnit.DAYS.between(first, accommodation.dateOf(booking.checkOutAt)))
        return (0 until nights).map { night ->
            PricedDate(first.plusDays(night), room.roomTotal / nights + if (night == nights - 1) room.roomTotal % nights else 0)
        }
    }

    private val MOVEMENT = setOf(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.CHECKED_OUT)

    fun days(
        bookings: List<OccupancyBooking>,
        from: LocalDate,
        to: LocalDate,
        accommodation: BookingAccommodation,
    ): List<OccupancyDay> {
        val span = ChronoUnit.DAYS.between(from, to).toInt() + 1
        val soldRooms = Array(span) { mutableSetOf<String>() }
        val soldUnassigned = IntArray(span)
        val soldRevenue = LongArray(span)
        val dayUse = IntArray(span)
        val dayUseRevenue = LongArray(span)
        val confirmed = IntArray(span)
        val confirmedRevenue = LongArray(span)
        val arrivals = IntArray(span)
        val departures = IntArray(span)
        val cancellations = IntArray(span)
        val noShows = IntArray(span)

        fun index(date: LocalDate) =
            ChronoUnit.DAYS
                .between(from, date)
                .toInt()
                .takeIf { it in 0 until span }

        for (booking in bookings) {
            val first = accommodation.dateOf(booking.checkInAt)
            val nights = ChronoUnit.DAYS.between(first, accommodation.dateOf(booking.checkOutAt))
            for (room in booking.rooms) {
                if (room.status in SOLD) {
                    val dates = soldRevenue(booking, room, accommodation)
                    if (room.ratePlan == RatePlan.HOUR) {
                        dates.minOfOrNull { it.date }?.let(::index)?.let { dayUse[it]++ }
                        for (priced in dates) index(priced.date)?.let { dayUseRevenue[it] += priced.amount }
                        continue
                    }
                    for (priced in dates) {
                        val at = index(priced.date) ?: continue
                        val roomId = priced.roomId ?: room.roomId
                        if (roomId == null) soldUnassigned[at]++ else soldRooms[at] += roomId
                        soldRevenue[at] += priced.amount
                    }
                    continue
                }
                if (room.status != BookingRoomStatus.PENDING || booking.status != BookingStatus.CONFIRMED) continue
                if (room.ratePlan != RatePlan.HOUR && room.pricedDates.isNotEmpty()) {
                    for (priced in room.pricedDates) {
                        val at = index(priced.date) ?: continue
                        confirmed[at]++
                        confirmedRevenue[at] += priced.amount
                    }
                    continue
                }
                for (night in 0 until nights) {
                    val at = index(first.plusDays(night)) ?: continue
                    confirmed[at]++
                    confirmedRevenue[at] += room.roomTotal / nights + if (night == nights - 1) room.roomTotal % nights else 0
                }
            }
            if (booking.status in MOVEMENT) {
                index(accommodation.dateOf(booking.checkedInAt ?: booking.checkInAt))?.let { arrivals[it]++ }
                index(accommodation.dateOf(booking.checkedOutAt ?: booking.checkOutAt))?.let { departures[it]++ }
            }
            if (booking.status == BookingStatus.CANCELLED) {
                booking.cancelledAt?.let { index(accommodation.dateOf(it))?.let { at -> cancellations[at]++ } }
            }
            if (booking.status == BookingStatus.NO_SHOW) {
                booking.noShowAt?.let { index(accommodation.dateOf(it))?.let { at -> noShows[at]++ } }
            }
        }
        return (0 until span).map {
            OccupancyDay(
                from.plusDays(it.toLong()),
                soldRooms[it].size + soldUnassigned[it],
                soldRevenue[it],
                confirmed[it],
                confirmedRevenue[it],
                arrivals[it],
                departures[it],
                cancellations[it],
                noShows[it],
                dayUse[it],
                dayUseRevenue[it],
            )
        }
    }
}
