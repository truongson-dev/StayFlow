package com.diid.stayflow.pricing

import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.model.EarlyHoursPrice
import com.diid.stayflow.pricing.domain.model.HourLatePrices
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.StandardStayTimes
import com.diid.stayflow.pricing.domain.model.SurchargePolicy
import com.diid.stayflow.pricing.domain.model.SurchargeTier
import com.diid.stayflow.pricing.domain.service.SurchargePricing
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

class SurchargePricingTest {
    private val pricing = SurchargePricing()
    private val scheduled = Instant.parse("2026-10-01T05:00:00Z")
    private val policy = SurchargePolicy(60_000, 50_000, 15, 30, 3, 6, 12, 50, 100, false)
    private var rateCalls = 0

    private fun early(
        duration: Duration,
        policy: SurchargePolicy = this.policy,
        rate: Long? = 1_000_001,
    ) = pricing.earlyCheckIn(scheduled, scheduled.minus(duration), policy) {
        rateCalls++
        rate
    }

    private fun late(
        duration: Duration,
        policy: SurchargePolicy = this.policy,
        rate: Long? = 1_000_001,
    ) = pricing.lateCheckOut(scheduled, scheduled.plus(duration), policy) {
        rateCalls++
        rate
    }

    @Test fun `early check-in within grace or after the scheduled time is free`() {
        assertEquals(SurchargeTier.NONE, early(Duration.ZERO).tier)
        assertEquals(0, early(Duration.ofSeconds(-600)).overMinutes)
        val grace = early(Duration.ofMinutes(15))
        assertEquals(SurchargeTier.NONE, grace.tier)
        assertEquals(15, grace.overMinutes)
        assertEquals(0, grace.amount)
        assertEquals(0, rateCalls)
    }

    @Test fun `early check-in past the half-day threshold charges a share of the night like late check-out`() {
        val edge = early(Duration.ofMinutes(15 + 180))
        assertEquals(SurchargeTier.HOURLY, edge.tier)
        assertEquals(180_000, edge.amount)
        val half = early(Duration.ofMinutes(15 + 181))
        assertEquals(SurchargeTier.HALF_DAY, half.tier)
        assertEquals(181, half.billedMinutes)
        assertEquals(500_001, half.amount)
        assertEquals(1_000_001, half.dailyRate)
        assertEquals(SurchargeTier.HALF_DAY, early(Duration.ofMinutes(15 + 360)).tier)
        val full = early(Duration.ofMinutes(15 + 361))
        assertEquals(SurchargeTier.FULL_DAY, full.tier)
        assertEquals(1_000_001, full.amount)
        // Unlike late check-out, an arrival a whole night early is still one night at most.
        assertEquals(1_000_001, early(Duration.ofHours(20)).amount)
    }

    @Test fun `early check-in never costs more than the night it replaces`() {
        val capped = early(Duration.ofMinutes(15 + 180), rate = 100_000)
        assertEquals(SurchargeTier.HOURLY, capped.tier)
        assertEquals(100_000, capped.amount)
        assertEquals(100_000, early(Duration.ofHours(10), policy.copy(fullDayPercent = 150), rate = 100_000).amount)
        // A room type without a rate keeps the hourly charge and cannot price a day tier.
        assertEquals(180_000, early(Duration.ofMinutes(15 + 180), rate = null).amount)
        val missing = assertThrows(PricingFailure::class.java) { early(Duration.ofHours(5), rate = null) }
        assertEquals("PRICING_RATE_MISSING", missing.code)
    }

    @Test fun `day stays are anchored to the standard check-in and check-out times of the policy`() {
        val zone = ZoneId.of("Asia/Ho_Chi_Minh")
        val times = StandardStayTimes(LocalTime.of(13, 0), LocalTime.of(11, 0))
        val closes = LocalTime.of(6, 0)
        // Booked 2026-10-01 14:00 local; the policy's 13:00 standard check-in decides what counts as early.
        val booked = Instant.parse("2026-10-01T07:00:00Z")
        assertEquals(Instant.parse("2026-10-01T06:00:00Z"), pricing.scheduledCheckIn(booked, RatePlan.DAY, times, zone, closes))
        assertEquals(booked, pricing.scheduledCheckIn(booked, RatePlan.HOUR, times, zone, closes))
        assertEquals(booked, pricing.scheduledCheckIn(booked, RatePlan.OVERNIGHT, times, zone, closes))
        // Booked for 10:00 local, the guest is still early before 13:00.
        val bookedEarly = Instant.parse("2026-10-01T03:00:00Z")
        assertEquals(Instant.parse("2026-10-01T06:00:00Z"), pricing.scheduledCheckIn(bookedEarly, RatePlan.DAY, times, zone, closes))
        // Booked to leave at 10:00 local: late only after the 11:00 standard check-out.
        val leaves = Instant.parse("2026-10-03T03:00:00Z")
        assertEquals(
            Instant.parse("2026-10-03T04:00:00Z"),
            pricing.scheduledCheckOut(leaves, listOf(RatePlan.DAY, RatePlan.DAY), times, zone),
        )
        // A departure agreed or extended past the standard time is not late.
        val extended = Instant.parse("2026-10-03T08:00:00Z")
        assertEquals(extended, pricing.scheduledCheckOut(extended, listOf(RatePlan.DAY), times, zone))
        assertEquals(leaves, pricing.scheduledCheckOut(leaves, listOf(RatePlan.DAY, RatePlan.HOUR), times, zone))
        assertEquals(leaves, pricing.scheduledCheckOut(leaves, emptyList(), times, zone))
        // B74 (ezCloud): a guest leaving on 2026-10-02, a day before the booked date, is late after 11:00 that day.
        val early = LocalDate.parse("2026-10-02")
        assertEquals(Instant.parse("2026-10-02T04:00:00Z"), pricing.scheduledCheckOut(leaves, listOf(RatePlan.DAY), times, zone, early))
        assertEquals(
            Instant.parse("2026-10-02T04:00:00Z"),
            pricing.scheduledCheckOut(extended, listOf(RatePlan.DAY), times, zone, early),
        )
        // The booked date itself, or a plan priced by its booked time, keeps the booked departure.
        assertEquals(
            Instant.parse("2026-10-03T04:00:00Z"),
            pricing.scheduledCheckOut(leaves, listOf(RatePlan.DAY), times, zone, LocalDate.parse("2026-10-03")),
        )
        assertEquals(leaves, pricing.scheduledCheckOut(leaves, listOf(RatePlan.OVERNIGHT), times, zone, early))
    }

    @Test fun `early check-in bills started minutes past grace in whole blocks`() {
        val one = early(Duration.ofMinutes(16))
        assertEquals(SurchargeTier.HOURLY, one.tier)
        assertEquals(30, one.billedMinutes)
        assertEquals(30_000, one.amount)
        assertEquals(16, early(Duration.ofMinutes(15).plusMillis(1)).overMinutes)
        assertEquals(30_000, early(Duration.ofMinutes(15).plusMillis(1)).amount)
        assertEquals(30, early(Duration.ofMinutes(45)).billedMinutes)
        assertEquals(60, early(Duration.ofMinutes(46)).billedMinutes)
        assertEquals(60_000, early(Duration.ofMinutes(46)).amount)
    }

    @Test fun `early check-in rounds the hourly amount half up and a zero price is free`() {
        assertEquals(25_001, early(Duration.ofMinutes(16), policy.copy(earlyCheckInPerHour = 50_001)).amount)
        val free = early(Duration.ofHours(2), policy.copy(earlyCheckInPerHour = 0))
        assertEquals(SurchargeTier.NONE, free.tier)
        assertEquals(0, free.amount)
        val minute = early(Duration.ofMinutes(1), policy.copy(roundingBlockMinutes = 1, graceMinutes = 0))
        assertEquals(1, minute.billedMinutes)
        assertEquals(1_000, minute.amount)
    }

    @Test fun `late check-out within grace is free without pricing a day`() {
        val grace = late(Duration.ofMinutes(15))
        assertEquals(SurchargeTier.NONE, grace.tier)
        assertEquals(15, grace.overMinutes)
        assertNull(grace.dailyRate)
        assertEquals(0, rateCalls)
    }

    @Test fun `late check-out up to the half-day threshold is hourly`() {
        val one = late(Duration.ofMinutes(15).plusMillis(1))
        assertEquals(SurchargeTier.HOURLY, one.tier)
        assertEquals(16, one.overMinutes)
        assertEquals(30, one.billedMinutes)
        assertEquals(25_000, one.amount)
        val edge = late(Duration.ofMinutes(15 + 180))
        assertEquals(SurchargeTier.HOURLY, edge.tier)
        assertEquals(180, edge.billedMinutes)
        assertEquals(150_000, edge.amount)
        // A free hour prices no day.
        assertEquals(SurchargeTier.NONE, late(Duration.ofHours(2), policy.copy(lateCheckOutPerHour = 0)).tier)
        assertEquals(2, rateCalls)
    }

    @Test fun `late check-out never costs more than the night it runs into`() {
        val capped = late(Duration.ofMinutes(15 + 180), rate = 100_000)
        assertEquals(SurchargeTier.HOURLY, capped.tier)
        assertEquals(180, capped.billedMinutes)
        assertEquals(100_000, capped.amount)
        assertEquals(100_000, capped.dailyRate)
        assertEquals(100_000, late(Duration.ofHours(10), policy.copy(fullDayPercent = 150), rate = 100_000).amount)
        // A room type without a rate keeps the hourly charge and cannot price a day tier.
        val unpriced = late(Duration.ofMinutes(15 + 180), rate = null)
        assertEquals(150_000, unpriced.amount)
        assertNull(unpriced.dailyRate)
        val missing = assertThrows(PricingFailure::class.java) { late(Duration.ofHours(5), rate = null) }
        assertEquals("PRICING_RATE_MISSING", missing.code)
    }

    @Test fun `late check-out past half day charges a rounded share of the daily rate`() {
        val half = late(Duration.ofMinutes(15 + 181))
        assertEquals(SurchargeTier.HALF_DAY, half.tier)
        assertEquals(181, half.billedMinutes)
        assertEquals(500_001, half.amount)
        assertEquals(1_000_001, half.dailyRate)
        assertEquals(SurchargeTier.HALF_DAY, late(Duration.ofMinutes(15 + 360)).tier)
        val full = late(Duration.ofMinutes(15 + 361))
        assertEquals(SurchargeTier.FULL_DAY, full.tier)
        assertEquals(1_000_001, full.amount)
        assertEquals(SurchargeTier.FULL_DAY, late(Duration.ofMinutes(719)).tier)
    }

    @Test fun `late check-out past the extension threshold is still priced by the day tiers`() {
        val full = late(Duration.ofMinutes(720))
        assertEquals(SurchargeTier.FULL_DAY, full.tier)
        assertEquals(1_000_001, full.amount)
        assertEquals(720, full.overMinutes)
    }

    @Test fun `a nightly stay late by the threshold owes the whole 24 hour periods as nights`() {
        fun nights(
            duration: Duration,
            policy: SurchargePolicy = this.policy.copy(extensionRequiredAfterHours = 24),
        ) = pricing.overdueNights(scheduled, scheduled.plus(duration), policy)
        // Below the threshold nothing changes: the tiers price the lateness.
        assertEquals(0, nights(Duration.ofHours(23)))
        assertEquals(0, nights(Duration.ofMinutes(15)))
        assertEquals(0, nights(Duration.ofSeconds(-60)))
        // From the threshold, whole 24 hour periods since the scheduled check-out.
        assertEquals(1, nights(Duration.ofHours(24)))
        assertEquals(1, nights(Duration.ofHours(47).plusMinutes(59)))
        assertEquals(2, nights(Duration.ofHours(51)))
        assertEquals(5, nights(Duration.ofDays(5).plusMinutes(1)))
        // A threshold under a day owes no night until the first full day: the tiers price what is left.
        assertEquals(0, nights(Duration.ofHours(15), policy))
        assertEquals(1, nights(Duration.ofHours(25), policy))
        // The rest counts from the scheduled time plus the nights, with the same tiers: 51 hours is 2 nights and 3 hours.
        val rest =
            pricing.lateCheckOut(scheduled.plus(Duration.ofDays(2)), scheduled.plus(Duration.ofHours(51)), policy) {
                1_000_000
            }
        assertEquals(SurchargeTier.HOURLY, rest.tier)
        assertEquals(180, rest.overMinutes)
        assertEquals(150_000, rest.amount)
    }

    @Test fun `an early departure stays capped at the night it runs into`() {
        // B74: the booking already holds the night the guest runs into, so the overstay is a day tier.
        val leaving = pricing.lateCheckOut(scheduled, scheduled.plus(Duration.ofMinutes(720)), policy) { 400_000 }
        assertEquals(SurchargeTier.FULL_DAY, leaving.tier)
        assertEquals(400_000, leaving.amount)
        val hourly = pricing.lateCheckOut(scheduled, scheduled.plus(Duration.ofMinutes(75)), policy) { 400_000 }
        assertEquals(SurchargeTier.HOURLY, hourly.tier)
        assertEquals(50_000, hourly.amount)
    }

    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val hourDue = Instant.parse("2026-10-01T07:00:00Z") // 14:00 local
    private val hourPrices = HourLatePrices(extraHour = 100_000, overnight = 500_000, day = 1_000_000)

    private fun hourLate(
        left: String,
        policy: SurchargePolicy = this.policy,
        prices: HourLatePrices? = hourPrices,
    ) = pricing.hourLateCheckOut(hourDue, Instant.parse(left), policy, LocalTime.of(22, 0), zone) {
        rateCalls++
        prices
    }

    @Test fun `an hour stay leaving late pays extra hours until the overnight start`() {
        // Left 18:00 local: four extra hours at the package's extra-hour price.
        val evening = hourLate("2026-10-01T11:00:00Z")
        assertEquals(0, evening.nights)
        assertEquals(SurchargeTier.HOURLY, evening.charge.tier)
        assertEquals(400_000, evening.charge.amount)
        assertEquals(1_000_000, evening.charge.dailyRate)
        // Within grace nothing is due and no price is read.
        rateCalls = 0
        val grace = hourLate("2026-10-01T07:15:00Z")
        assertEquals(SurchargeTier.NONE, grace.charge.tier)
        assertEquals(0, grace.charge.amount)
        assertEquals(0, rateCalls)
        // Rounding blocks apply to the minutes after grace, like every other late check-out.
        assertEquals(50_000, hourLate("2026-10-01T07:45:00Z").charge.amount)
    }

    @Test fun `an hour stay late past the overnight start pays one overnight and level 0 is capped at it`() {
        // 21:30 local is 7.5 hours late: 750k of hours would pass the overnight price, so it pays 500k.
        val capped = hourLate("2026-10-01T14:30:00Z")
        assertEquals(SurchargeTier.HOURLY, capped.charge.tier)
        assertEquals(500_000, capped.charge.amount)
        // 22:00 sharp is not past the start; one minute more is.
        assertEquals(SurchargeTier.HOURLY, hourLate("2026-10-01T15:00:00Z").charge.tier)
        // 09:00 the next day: past the overnight start, one overnight price whatever the hours.
        val morning = hourLate("2026-10-02T02:00:00Z")
        assertEquals(0, morning.nights)
        assertEquals(SurchargeTier.OVERNIGHT, morning.charge.tier)
        assertEquals(500_000, morning.charge.amount)
        // Past the start with a dearer overnight than the day, the day price caps it.
        assertEquals(
            300_000,
            hourLate("2026-10-02T02:00:00Z", prices = HourLatePrices(100_000, 500_000, 300_000)).charge.amount,
        )
    }

    @Test fun `an hour stay late a whole day pays a day and restarts the cascade`() {
        // 15:00 the next day: one day (a night, dated by the caller) and one extra hour.
        val next = hourLate("2026-10-02T08:00:00Z")
        assertEquals(1, next.nights)
        assertEquals(SurchargeTier.HOURLY, next.charge.tier)
        assertEquals(100_000, next.charge.amount)
        assertEquals(60, next.charge.overMinutes)
        // Exactly 24 hours late is one day and nothing else.
        val exact = hourLate("2026-10-02T07:00:00Z")
        assertEquals(1, exact.nights)
        assertEquals(SurchargeTier.NONE, exact.charge.tier)
        // Two days late and the evening of the third: two days, then level 0 again, and level 1 past the start.
        val two = hourLate("2026-10-03T11:00:00Z")
        assertEquals(2, two.nights)
        assertEquals(400_000, two.charge.amount)
        val overnight = hourLate("2026-10-04T02:00:00Z")
        assertEquals(2, overnight.nights)
        assertEquals(SurchargeTier.OVERNIGHT, overnight.charge.tier)
        assertEquals(500_000, overnight.charge.amount)
        // The rest counts from the check-out time of the day it restarts on.
        val readFrom = mutableListOf<Instant>()
        pricing.hourLateCheckOut(hourDue, Instant.parse("2026-10-03T11:00:00Z"), policy, LocalTime.of(22, 0), zone) {
            readFrom += it
            hourPrices
        }
        assertEquals(listOf(Instant.parse("2026-10-03T07:00:00Z")), readFrom)
    }

    @Test fun `an hour stay late without a rate is refused and a free price is free`() {
        val missing = assertThrows(PricingFailure::class.java) { hourLate("2026-10-01T11:00:00Z", prices = null) }
        assertEquals("PRICING_RATE_MISSING", missing.code)
        val free = hourLate("2026-10-02T02:00:00Z", prices = HourLatePrices(0, 0, 0))
        assertEquals(SurchargeTier.NONE, free.charge.tier)
        assertEquals(0, free.charge.amount)
        // The day a stay sleeps past is owed whatever the overnight price: only the rest needs a price.
        assertEquals(1, hourLate("2026-10-02T07:10:00Z", prices = null).nights)
    }

    @Test fun `a full-day threshold below half day skips the half-day tier`() {
        val swapped = policy.copy(halfDayAfterHours = 6, fullDayAfterHours = 3)
        assertEquals(SurchargeTier.HOURLY, late(Duration.ofMinutes(15 + 360), swapped).tier)
        assertEquals(SurchargeTier.FULL_DAY, late(Duration.ofMinutes(15 + 361), swapped).tier)
    }

    @Test fun `a day stay arriving after midnight before the business-day close is late for the previous night`() {
        val zone = ZoneId.of("Asia/Ho_Chi_Minh")
        val times = StandardStayTimes(LocalTime.of(14, 0), LocalTime.of(12, 0))
        val closes = LocalTime.of(6, 0)
        // A walk-in at 02:00 local on 24/10 belongs to business date 23/10: it runs from 23/10 14:00, so it is not early.
        val walkIn = Instant.parse("2026-10-23T19:00:00Z")
        val scheduled = pricing.scheduledCheckIn(walkIn, RatePlan.DAY, times, zone, closes)
        assertEquals(Instant.parse("2026-10-23T07:00:00Z"), scheduled)
        val charge = pricing.earlyCheckIn(scheduled, walkIn, policy) { error("a late arrival needs no rate") }
        assertEquals(SurchargeTier.NONE, charge.tier)
        assertEquals(0, charge.amount)
        // At the close itself the new business date starts: 06:00 is eight hours early for 24/10 14:00.
        val atClose = Instant.parse("2026-10-23T23:00:00Z")
        assertEquals(Instant.parse("2026-10-24T07:00:00Z"), pricing.scheduledCheckIn(atClose, RatePlan.DAY, times, zone, closes))
        // A booking for the night of 26/10 is still early when its guest turns up at 00:30 on 26/10 (business 25/10).
        val booked = Instant.parse("2026-10-26T07:00:00Z")
        val night = pricing.scheduledCheckIn(booked, RatePlan.DAY, times, zone, closes)
        assertEquals(booked, night)
        assertEquals(
            SurchargeTier.FULL_DAY,
            pricing.earlyCheckIn(night, Instant.parse("2026-10-25T17:30:00Z"), policy) { 1_000_000 }.tier,
        )
        // Midnight as the close keeps calendar dates.
        assertEquals(Instant.parse("2026-10-24T07:00:00Z"), pricing.scheduledCheckIn(walkIn, RatePlan.DAY, times, zone, LocalTime.MIDNIGHT))
    }

    @Test fun `an hourly package arriving early buys extra hours at its extra-hour price capped at the package`() {
        val asked = mutableListOf<Long>()

        fun hour(
            early: Duration,
            extraHour: Long = 50_000,
            packagePrice: Long = 200_000,
        ) = pricing.earlyHourCheckIn(scheduled, scheduled.minus(early), policy) { hours ->
            asked += hours
            EarlyHoursPrice(hours * extraHour, packagePrice)
        }
        // Within the 15-minute grace it is free and nothing is priced.
        assertEquals(SurchargeTier.NONE, hour(Duration.ofMinutes(15)).tier)
        assertEquals(emptyList<Long>(), asked)
        // 16 minutes early: one started chargeable minute bills one extra hour.
        val one = hour(Duration.ofMinutes(16))
        assertEquals(SurchargeTier.HOURLY, one.tier)
        assertEquals(16, one.overMinutes)
        assertEquals(60, one.billedMinutes)
        assertEquals(50_000, one.amount)
        assertEquals(200_000, one.dailyRate)
        // 2h15m past the grace is three started hours.
        assertEquals(150_000, hour(Duration.ofMinutes(15 + 121)).amount)
        assertEquals(listOf(1L, 3L), asked)
        // Never more than the package itself, however early.
        val capped = hour(Duration.ofHours(10))
        assertEquals(SurchargeTier.HOURLY, capped.tier)
        assertEquals(200_000, capped.amount)
        // A zero extra-hour price makes early arrival free.
        assertEquals(SurchargeTier.NONE, hour(Duration.ofHours(2), extraHour = 0).tier)
        val missing =
            assertThrows(PricingFailure::class.java) {
                pricing.earlyHourCheckIn(scheduled, scheduled.minus(Duration.ofHours(2)), policy) { null }
            }
        assertEquals("PRICING_RATE_MISSING", missing.code)
    }
}
