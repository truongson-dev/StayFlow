package com.diid.stayflow.pricing.domain.service

import com.diid.stayflow.pricing.domain.exception.PricingInvalidInputReason
import com.diid.stayflow.pricing.domain.exception.conflict
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.exception.rejected
import com.diid.stayflow.pricing.domain.model.EarlyHoursPrice
import com.diid.stayflow.pricing.domain.model.HourLatePrices
import com.diid.stayflow.pricing.domain.model.OvernightWindow
import com.diid.stayflow.pricing.domain.model.PricedDate
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.RoomQuote
import com.diid.stayflow.pricing.domain.model.RoomRatePrices
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.model.StayQuote
import com.diid.stayflow.pricing.domain.model.StayRoom
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Stay window with its business dates resolved in the accommodation time zone. [checkInDate] is the business date of
 * the arrival: before [businessDayClosesAt] in the morning (the accommodation's business-day close) the previous
 * date's business day is still open, so a guest arriving at 02:00 is a late arrival for that night, as a PMS rollover
 * period checks such a guest into the previous business date (B76). [checkOutDate] is the calendar date of the departure.
 */
data class StayWindow(
    val checkIn: Instant,
    val checkOut: Instant,
    val zone: ZoneId,
    val businessDayClosesAt: LocalTime = LocalTime.MIDNIGHT,
) {
    init {
        if (!checkOut.isAfter(checkIn)) {
            invalid("checkOut must be after checkIn", "checkOut", PricingInvalidInputReason.CHECK_OUT_MUST_BE_AFTER_CHECK_IN)
        }
    }

    val checkInDate: LocalDate get() = businessDate(checkIn, zone, businessDayClosesAt)
    val checkOutDate: LocalDate get() = LocalDate.ofInstant(checkOut, zone)
}

/** The business date [instant] belongs to in [zone]: before [closesAt] in the morning it is still the previous date's. */
fun businessDate(
    instant: Instant,
    zone: ZoneId,
    closesAt: LocalTime,
): LocalDate =
    LocalDateTime
        .ofInstant(instant, zone)
        .minusSeconds(closesAt.toSecondOfDay().toLong())
        .toLocalDate()

/**
 * Pure DiPMS stay pricing (contract 02 §2). A stay is priced per business date, as PMSs post room revenue per night
 * audit: early arrival and late departure are `stay.surcharge` charges, never extra nights.
 */
class StayPricing {
    /** Billed hours: any started hour counts, minimum 1. */
    fun hours(window: StayWindow): Long =
        maxOf(1, PricingArithmetic.ceilDiv(PricingArithmetic.millisBetween(window.checkIn, window.checkOut), HOUR_MS))

    /**
     * Business dates a DAY stay is charged: checkInDate ≤ d < checkOutDate, or the check-in date of a same-date stay.
     * An arrival before the business-day close starts on the previous date (B76).
     */
    fun nights(window: StayWindow): List<LocalDate> =
        window.checkInDate.datesUntil(maxOf(window.checkInDate.plusDays(1), window.checkOutDate)).toList()

    /**
     * The night N an OVERNIGHT stay sleeps: it starts at or after [OvernightWindow.start] on N (or after midnight
     * but before [OvernightWindow.end] on N + 1) and ends by [OvernightWindow.end] on N + 1.
     */
    fun overnightNight(
        window: StayWindow,
        overnight: OvernightWindow,
    ): LocalDate {
        val night = nightStarted(window.checkIn, window.zone, overnight)
        if (night == null ||
            window.checkOut.isAfter(
                night
                    .plusDays(1)
                    .atTime(overnight.end)
                    .atZone(window.zone)
                    .toInstant(),
            )
        ) {
            rejected(
                "PRICING_OVERNIGHT_OUT_OF_WINDOW",
                "OVERNIGHT covers one night from ${overnight.start.format(HH_MM)} to ${overnight.end.format(HH_MM)}",
                mapOf("startTime" to overnight.start.format(HH_MM), "endTime" to overnight.end.format(HH_MM)),
            )
        }
        return night
    }

    /** Every active rule covering [date] for the room type adds up. */
    fun seasonPct(
        rules: List<SeasonalPriceRule>,
        roomTypeId: String,
        date: LocalDate,
    ): Int = rules.filter { it.covers(roomTypeId, date) }.sumOf { it.deltaPct }

    /** round(amount × (100 + pct) / 100); stacked discounts below -100% floor at zero, never negative. */
    fun applySeason(
        amount: Long,
        pct: Int,
    ): Long = PricingArithmetic.roundHalfUp(PricingArithmetic.times(amount, maxOf(0L, 100L + pct)), 100)

    /**
     * HOUR: first hour + extra hours, with the seasons of the check-in date. DAY: the day price on every business
     * date with that date's seasons. OVERNIGHT: the overnight price for the one night of [overnight], with that
     * night's seasons. With no plan, HOUR up to [HOUR_DAY_THRESHOLD] hours, else DAY.
     */
    fun charge(
        roomTypeId: String,
        prices: RoomRatePrices,
        window: StayWindow,
        requested: RatePlan?,
        rules: List<SeasonalPriceRule>,
        overnight: OvernightWindow? = null,
    ): RoomQuote {
        val hours = hours(window)
        val plan = requested ?: if (hours <= HOUR_DAY_THRESHOLD) RatePlan.HOUR else RatePlan.DAY
        return when (plan) {
            RatePlan.OVERNIGHT -> {
                val night = overnightNight(window, requireNotNull(overnight) { "OVERNIGHT needs the overnight window" })
                val dates = listOf(priced(night, prices.priceOvernight, roomTypeId, rules))
                room(roomTypeId, plan, 1, 0, prices.priceOvernight, dates)
            }

            // An explicit HOUR plan never rolls up to DAY, however long the stay.
            RatePlan.HOUR -> {
                val amount = PricingArithmetic.plus(prices.priceFirstHour, PricingArithmetic.times(hours - 1, prices.priceExtraHour))
                room(roomTypeId, plan, 0, hours, amount, listOf(priced(window.checkInDate, amount, roomTypeId, rules)))
            }

            RatePlan.DAY -> {
                daily(roomTypeId, plan, prices, nights(window), rules)
            }
        }
    }

    /**
     * What an in-house room adds when its check-out moves from [StayRoom.pricedUntil] to the window's check-out; the
     * dates already priced keep their price. DAY and OVERNIGHT add the day price on every business date not yet
     * charged (the overnight price covers its one night only); HOUR adds the extra hours, with the check-in date's
     * seasons.
     */
    fun extension(
        room: StayRoom,
        prices: RoomRatePrices,
        window: StayWindow,
        rules: List<SeasonalPriceRule>,
        overnight: OvernightWindow? = null,
    ): RoomQuote {
        val until = requireNotNull(room.pricedUntil) { "Extension needs the priced check-out" }
        val plan = room.ratePlan ?: invalid("ratePlan is required to extend a priced stay", "ratePlan")
        if (!until.isAfter(window.checkIn) || !window.checkOut.isAfter(until)) {
            invalid("pricedUntil must lie between checkIn and checkOut", "pricedUntil")
        }
        val before = window.copy(checkOut = until)
        return when (plan) {
            RatePlan.HOUR -> {
                val added = hours(window) - hours(before)
                val amount = PricingArithmetic.times(added, prices.priceExtraHour)
                val dates = if (added == 0L) emptyList() else listOf(priced(window.checkInDate, amount, room.roomTypeId, rules))
                room(room.roomTypeId, plan, 0, added, amount, dates)
            }

            RatePlan.DAY, RatePlan.OVERNIGHT -> {
                val charged =
                    if (plan == RatePlan.DAY) {
                        nights(before).toSet()
                    } else {
                        // Its one night plus every day-priced date an earlier extension added before the priced check-out.
                        val hotel = requireNotNull(overnight) { "OVERNIGHT needs the overnight window" }
                        val night = nightStarted(before.checkIn, before.zone, hotel) ?: before.checkInDate
                        night.datesUntil(maxOf(night.plusDays(1), before.checkOutDate)).toList().toSet()
                    }
                daily(room.roomTypeId, plan, prices, nights(window).filterNot { it in charged }, rules)
            }
        }
    }

    /**
     * B85: an HOUR package whose guest arrives early buys [hours] extra hours at the package's extra-hour price, with
     * the seasons of its date (as [extension] adds hours), never more than the package over [window] itself.
     */
    fun earlyHours(
        roomTypeId: String,
        prices: RoomRatePrices,
        window: StayWindow,
        hours: Long,
        rules: List<SeasonalPriceRule>,
    ): EarlyHoursPrice {
        val pct = seasonPct(rules, roomTypeId, window.checkInDate)
        val extra = applySeason(PricingArithmetic.times(hours, prices.priceExtraHour), pct)
        return EarlyHoursPrice(extra, charge(roomTypeId, prices, window, RatePlan.HOUR, rules).roomTotal)
    }

    /** The extra-hour, overnight and day prices of [roomTypeId] for an HOUR stay late from [date], with that date's seasons. */
    fun hourLatePrices(
        roomTypeId: String,
        prices: RoomRatePrices,
        date: LocalDate,
        rules: List<SeasonalPriceRule>,
    ): HourLatePrices {
        val pct = seasonPct(rules, roomTypeId, date)
        return HourLatePrices(
            applySeason(prices.priceExtraHour, pct),
            applySeason(prices.priceOvernight, pct),
            applySeason(prices.priceDay, pct),
        )
    }

    fun quote(
        window: StayWindow,
        rooms: List<StayRoom>,
        rates: Map<String, RoomRatePrices>,
        rules: List<SeasonalPriceRule>,
        overnight: OvernightWindow? = null,
    ): StayQuote {
        if (rooms.isEmpty() || rooms.size > MAX_ROOMS) invalid("rooms must contain 1 to $MAX_ROOMS entries", "rooms")
        val priced =
            rooms.map { room ->
                val prices =
                    rates[room.roomTypeId]
                        ?: conflict("PRICING_RATE_MISSING", "Room type has no rate", mapOf("roomTypeId" to room.roomTypeId))
                if (room.pricedUntil == null) {
                    charge(room.roomTypeId, prices, window, room.ratePlan, rules, overnight)
                } else {
                    extension(room, prices, window, rules, overnight)
                }
            }
        return StayQuote(priced, priced.fold(0L) { sum, room -> PricingArithmetic.plus(sum, room.roomTotal) })
    }

    /** N when [checkIn] is at or after the window start on N, or before its end on N + 1; null otherwise. */
    private fun nightStarted(
        checkIn: Instant,
        zone: ZoneId,
        overnight: OvernightWindow,
    ): LocalDate? {
        val arrival = LocalDateTime.ofInstant(checkIn, zone)
        return when {
            !arrival.toLocalTime().isBefore(overnight.start) -> arrival.toLocalDate()
            arrival.toLocalTime().isBefore(overnight.end) -> arrival.toLocalDate().minusDays(1)
            else -> null
        }
    }

    private fun daily(
        roomTypeId: String,
        plan: RatePlan,
        prices: RoomRatePrices,
        nights: List<LocalDate>,
        rules: List<SeasonalPriceRule>,
    ): RoomQuote {
        val base = PricingArithmetic.times(nights.size.toLong(), prices.priceDay)
        return room(roomTypeId, plan, nights.size.toLong(), 0, base, nights.map { priced(it, prices.priceDay, roomTypeId, rules) })
    }

    private fun priced(
        date: LocalDate,
        amount: Long,
        roomTypeId: String,
        rules: List<SeasonalPriceRule>,
    ): PricedDate {
        val pct = seasonPct(rules, roomTypeId, date)
        return PricedDate(date, pct, applySeason(amount, pct))
    }

    private fun room(
        roomTypeId: String,
        plan: RatePlan,
        nights: Long,
        hours: Long,
        base: Long,
        dates: List<PricedDate>,
    ): RoomQuote {
        val total = dates.fold(0L) { sum, date -> PricingArithmetic.plus(sum, date.amount) }
        val shared = dates.map { it.seasonPct }.distinct()
        val pct =
            when {
                shared.size <= 1 -> shared.singleOrNull() ?: 0
                base == 0L -> 0
                else -> PricingArithmetic.roundHalfUp(PricingArithmetic.times(total - base, 100), base).toInt()
            }
        return RoomQuote(roomTypeId, plan, nights, hours, base, pct, total, dates)
    }

    companion object {
        /** A stay up to this many hours is sold by the hour when no plan is requested. */
        const val HOUR_DAY_THRESHOLD = 6L
        const val MAX_ROOMS = 50
        private const val HOUR_MS = 3_600_000L
        private val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    }
}
