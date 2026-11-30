package com.diid.stayflow.pricing.domain.service

import com.diid.stayflow.pricing.domain.exception.conflict
import com.diid.stayflow.pricing.domain.model.EarlyHoursPrice
import com.diid.stayflow.pricing.domain.model.HourLateCharge
import com.diid.stayflow.pricing.domain.model.HourLatePrices
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.StandardStayTimes
import com.diid.stayflow.pricing.domain.model.SurchargeCharge
import com.diid.stayflow.pricing.domain.model.SurchargePolicy
import com.diid.stayflow.pricing.domain.model.SurchargeTier
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Early check-in and late check-out surcharges (contract 02 §2, DiPMS `late-checkout.ts`). */
class SurchargePricing {
    /**
     * Mirrors the late check-out tiers on chargeable minutes `c = early - grace`: within grace free; `c <=
     * halfDayAfterHours` hourly in rounding blocks; `c <= max(half, full)` half day; otherwise full day. Like Mews and
     * ezCloud, an early arrival never costs more than the night it replaces: every tier is capped at [dailyRate], the
     * arrival night's DAY rate. [dailyRate] is only evaluated once a charge is due; null means the room type has no
     * rate, which leaves the hourly charge uncapped and refuses the day tiers (`PRICING_RATE_MISSING`).
     */
    fun earlyCheckIn(
        scheduled: Instant,
        actual: Instant,
        policy: SurchargePolicy,
        dailyRate: () -> Long?,
    ): SurchargeCharge {
        val early = startedMinutes(actual, scheduled)
        val chargeable = early - maxOf(0, policy.graceMinutes)
        if (chargeable <= 0) return SurchargeCharge(SurchargeTier.NONE, early, 0, 0)
        if (chargeable <= maxOf(1, policy.halfDayAfterHours) * 60L) {
            val billed = blocks(chargeable, policy)
            val amount = hourly(billed, policy.earlyCheckInPerHour)
            if (amount <= 0) return SurchargeCharge(SurchargeTier.NONE, early, billed, 0)
            val rate = dailyRate()
            return SurchargeCharge(SurchargeTier.HOURLY, early, billed, rate?.let { minOf(amount, it) } ?: amount, rate)
        }
        val rate = dailyRate() ?: conflict("PRICING_RATE_MISSING", "Room type has no rate")
        return if (chargeable <= maxOf(policy.halfDayAfterHours, policy.fullDayAfterHours) * 60L) {
            SurchargeCharge(SurchargeTier.HALF_DAY, early, chargeable, minOf(rate, percentOf(rate, policy.halfDayPercent)), rate)
        } else {
            SurchargeCharge(SurchargeTier.FULL_DAY, early, chargeable, minOf(rate, percentOf(rate, policy.fullDayPercent)), rate)
        }
    }

    /**
     * B85: an HOUR package arriving early buys extra hours, not a share of a night. Chargeable minutes `c = early -
     * grace` are billed as started hours: [price] prices that many hours at the package's extra-hour price (null: the
     * room type has no rate, `PRICING_RATE_MISSING`), capped at the package price. A zero extra-hour price is free.
     */
    fun earlyHourCheckIn(
        scheduled: Instant,
        actual: Instant,
        policy: SurchargePolicy,
        price: (hours: Long) -> EarlyHoursPrice?,
    ): SurchargeCharge {
        val early = startedMinutes(actual, scheduled)
        val chargeable = early - maxOf(0, policy.graceMinutes)
        if (chargeable <= 0) return SurchargeCharge(SurchargeTier.NONE, early, 0, 0)
        val hours = PricingArithmetic.ceilDiv(chargeable, HOUR_MINUTES)
        val billed = PricingArithmetic.times(hours, HOUR_MINUTES)
        val priced = price(hours) ?: conflict("PRICING_RATE_MISSING", "Room type has no rate")
        val amount = minOf(priced.extraHours, priced.packagePrice)
        if (amount <= 0) return SurchargeCharge(SurchargeTier.NONE, early, billed, 0)
        return SurchargeCharge(SurchargeTier.HOURLY, early, billed, amount, priced.packagePrice)
    }

    /**
     * A DAY stay arrives at the standard check-in time of its arrival's business date, whatever time the booking (or a
     * walk-in) names: arriving before it is what the early check-in surcharge prices. Before the business-day close
     * ([businessDayClosesAt]) in the morning the arrival belongs to the previous date (B76), so a guest booked or
     * walking in at 02:00 is late for that night, never early for the next. Other plans keep the booked time.
     */
    fun scheduledCheckIn(
        booked: Instant,
        ratePlan: RatePlan,
        times: StandardStayTimes,
        zone: ZoneId,
        businessDayClosesAt: LocalTime,
    ): Instant =
        if (ratePlan == RatePlan.DAY) {
            businessDate(booked, zone, businessDayClosesAt)
                .atTime(times.checkIn)
                .atZone(zone)
                .toInstant()
        } else {
            booked
        }

    /**
     * Rooms all on DAY leave at the standard check-out time of the departure date, or at the booked time when the
     * booking was given (or extended to) a later departure, which the desk agreed and re-priced; otherwise the booked
     * time. Rooms all on DAY leaving before the booked date ([departureDate], B74 early departure) leave at the standard
     * check-out time of that date.
     */
    fun scheduledCheckOut(
        booked: Instant,
        ratePlans: List<RatePlan>,
        times: StandardStayTimes,
        zone: ZoneId,
        departureDate: LocalDate? = null,
    ): Instant {
        if (ratePlans.isEmpty() || ratePlans.any { it != RatePlan.DAY }) return booked
        if (departureDate != null && departureDate.isBefore(LocalDate.ofInstant(booked, zone))) {
            return departureDate.atTime(times.checkOut).atZone(zone).toInstant()
        }
        return maxOf(booked, at(booked, times.checkOut, zone))
    }

    /**
     * Tiers on chargeable minutes `c = late - grace`: within grace free; `c <= halfDayAfterHours` hourly; `c <=
     * max(half, full)` half day; otherwise full day. As for [earlyCheckIn] (Mews, ezCloud), a late departure never
     * costs more than the night it runs into: every tier is capped at [dailyRate]. [dailyRate] is only evaluated once a
     * charge is due; null means a room type has no rate, which leaves the hourly charge uncapped (an unpriced room type
     * does not block hourly or free check-outs) and refuses the day tiers (`PRICING_RATE_MISSING`).
     */
    fun lateCheckOut(
        scheduled: Instant,
        actual: Instant,
        policy: SurchargePolicy,
        dailyRate: () -> Long?,
    ): SurchargeCharge {
        val late = startedMinutes(scheduled, actual)
        val grace = maxOf(0, policy.graceMinutes).toLong()
        if (late <= grace) return SurchargeCharge(SurchargeTier.NONE, late, 0, 0)
        val chargeable = late - grace
        if (chargeable <= maxOf(1, policy.halfDayAfterHours) * 60L) {
            val billed = blocks(chargeable, policy)
            val amount = hourly(billed, policy.lateCheckOutPerHour)
            if (amount <= 0) return SurchargeCharge(SurchargeTier.NONE, late, billed, 0)
            val rate = dailyRate()
            return SurchargeCharge(SurchargeTier.HOURLY, late, billed, rate?.let { minOf(amount, it) } ?: amount, rate)
        }
        val rate = dailyRate() ?: conflict("PRICING_RATE_MISSING", "Room type has no rate")
        return if (chargeable <= maxOf(policy.halfDayAfterHours, policy.fullDayAfterHours) * 60L) {
            SurchargeCharge(SurchargeTier.HALF_DAY, late, chargeable, minOf(rate, percentOf(rate, policy.halfDayPercent)), rate)
        } else {
            SurchargeCharge(SurchargeTier.FULL_DAY, late, chargeable, minOf(rate, percentOf(rate, policy.fullDayPercent)), rate)
        }
    }

    /**
     * An HOUR stay leaving late pays by levels, each capped at the price of the next:
     *
     * ```text
     * level 0  extra hours at the package's extra-hour price, until the hotel's overnight start
     * level 1  past that start, one overnight price
     * level 2  every 24 h late: one day price (a night, priced by its date by the caller); the rest starts again at level 0
     * ```
     *
     * Within grace it is free; the hours of level 0 are the minutes after grace in rounding blocks, as for
     * [lateCheckOut]. [prices] is only evaluated once a charge is due, from the instant the rest counts from; null means
     * the room type has no rate (`PRICING_RATE_MISSING`), nothing else is made up for it.
     */
    fun hourLateCheckOut(
        scheduled: Instant,
        actual: Instant,
        policy: SurchargePolicy,
        overnightStart: LocalTime,
        zone: ZoneId,
        prices: (from: Instant) -> HourLatePrices?,
    ): HourLateCharge {
        val late = startedMinutes(scheduled, actual)
        val grace = maxOf(0, policy.graceMinutes).toLong()
        if (late <= grace) return HourLateCharge(0, SurchargeCharge(SurchargeTier.NONE, late, 0, 0))
        val nights = Math.toIntExact(late / DAY_MINUTES)
        val from = scheduled.atZone(zone).plusDays(nights.toLong()).toInstant()
        val rest = startedMinutes(from, actual)
        if (rest <= grace) return HourLateCharge(nights, SurchargeCharge(SurchargeTier.NONE, rest, 0, 0))
        val price = prices(from) ?: conflict("PRICING_RATE_MISSING", "Room type has no rate")
        val night = minOf(price.overnight, price.day)
        val chargeable = rest - grace
        val billed = blocks(chargeable, policy)
        val charge =
            if (actual.isAfter(overnightStartAfter(from, overnightStart, zone))) {
                SurchargeCharge(if (night > 0) SurchargeTier.OVERNIGHT else SurchargeTier.NONE, rest, billed, night, price.day)
            } else {
                val amount = minOf(hourly(billed, price.extraHour), night)
                SurchargeCharge(if (amount > 0) SurchargeTier.HOURLY else SurchargeTier.NONE, rest, billed, amount, price.day)
            }
        return HourLateCharge(nights, charge)
    }

    /**
     * A nightly (DAY or OVERNIGHT) stay left past the booked check-out owes whole nights once it is late by the extension
     * threshold: the number of whole 24-hour periods since [scheduled], 0 below the threshold or within grace. The
     * nights are priced by their dates (the caller quotes them); the rest of the lateness is [lateCheckOut]'s from
     * [scheduled] plus that many days.
     */
    fun overdueNights(
        scheduled: Instant,
        actual: Instant,
        policy: SurchargePolicy,
    ): Int {
        val late = startedMinutes(scheduled, actual)
        if (late <= maxOf(0, policy.graceMinutes) || late < maxOf(1, policy.extensionRequiredAfterHours) * 60L) return 0
        return Math.toIntExact(late / DAY_MINUTES)
    }

    private fun at(
        instant: Instant,
        time: LocalTime,
        zone: ZoneId,
    ): Instant =
        LocalDate
            .ofInstant(instant, zone)
            .atTime(time)
            .atZone(zone)
            .toInstant()

    /** The first [start] of the hotel's overnight window strictly after [from]. */
    private fun overnightStartAfter(
        from: Instant,
        start: LocalTime,
        zone: ZoneId,
    ): Instant {
        val at = from.atZone(zone)
        val first = at.toLocalDate().atTime(start).atZone(zone)
        return (
            if (first.isAfter(at)) {
                first
            } else {
                at
                    .toLocalDate()
                    .plusDays(1)
                    .atTime(start)
                    .atZone(zone)
            }
        ).toInstant()
    }

    /** Started minutes from [from] to [to]; zero when [to] is not after [from]. */
    private fun startedMinutes(
        from: Instant,
        to: Instant,
    ): Long = maxOf(0, PricingArithmetic.ceilDiv(PricingArithmetic.millisBetween(from, to), MINUTE_MS))

    private fun blocks(
        minutes: Long,
        policy: SurchargePolicy,
    ): Long {
        val block = maxOf(1, policy.roundingBlockMinutes).toLong()
        return PricingArithmetic.times(PricingArithmetic.ceilDiv(minutes, block), block)
    }

    private fun hourly(
        billedMinutes: Long,
        perHour: Long,
    ): Long = maxOf(0, PricingArithmetic.roundHalfUp(PricingArithmetic.times(billedMinutes, perHour), 60))

    private fun percentOf(
        amount: Long,
        percent: Int,
    ): Long = maxOf(0, PricingArithmetic.roundHalfUp(PricingArithmetic.times(amount, percent.toLong()), 100))

    private companion object {
        const val MINUTE_MS = 60_000L
        const val HOUR_MINUTES = 60L
        const val DAY_MINUTES = 24 * HOUR_MINUTES
    }
}
