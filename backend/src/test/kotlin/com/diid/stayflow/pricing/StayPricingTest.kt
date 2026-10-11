package com.diid.stayflow.pricing

import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.model.EarlyHoursPrice
import com.diid.stayflow.pricing.domain.model.OvernightWindow
import com.diid.stayflow.pricing.domain.model.PricedDate
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.RoomQuote
import com.diid.stayflow.pricing.domain.model.RoomRatePrices
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.model.StayQuote
import com.diid.stayflow.pricing.domain.model.StayRoom
import com.diid.stayflow.pricing.domain.service.PricingArithmetic
import com.diid.stayflow.pricing.domain.service.StayPricing
import com.diid.stayflow.pricing.domain.service.StayWindow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/** Contract 02 §2: a stay is priced per business date of the accommodation. */
class StayPricingTest {
    private val pricing = StayPricing()
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val start = Instant.parse("2026-09-30T05:00:00Z")
    private val prices = RoomRatePrices(500_000, 100_000, 50_000, 300_000)
    private val superior = RoomRatePrices(450_000, 100_000, 50_000, 300_000)
    private val rates = mapOf("rt-a" to prices, "rt-b" to RoomRatePrices(800_000, 150_000, 70_000, 400_000), "superior" to superior)
    private val overnight = OvernightWindow(LocalTime.of(22, 0), LocalTime.of(12, 0))

    private fun window(duration: Duration) = StayWindow(start, start.plus(duration), zone)

    /** A wall-clock time of the accommodation, e.g. `2026-10-10T10:00`. */
    private fun at(local: String): Instant = LocalDateTime.parse(local).atZone(zone).toInstant()

    private fun quote(
        duration: Duration,
        plan: RatePlan?,
        rules: List<SeasonalPriceRule> = emptyList(),
    ) = pricing.quote(window(duration), listOf(StayRoom("rt-a", plan)), rates, rules, overnight).rooms.single()

    /** One Superior room (450,000 VND a night) between two local times. */
    private fun superior(
        checkIn: String,
        checkOut: String,
        plan: RatePlan? = RatePlan.DAY,
        rules: List<SeasonalPriceRule> = emptyList(),
        pricedUntil: String? = null,
    ): RoomQuote =
        pricing
            .quote(
                StayWindow(at(checkIn), at(checkOut), zone),
                listOf(StayRoom("superior", plan, pricedUntil?.let(::at))),
                rates,
                rules,
                overnight,
            ).rooms
            .single()

    private fun dates(vararg entries: Pair<String, Long>) = entries.map { (date, amount) -> LocalDate.parse(date) to amount }

    private fun RoomQuote.charged() = dates.map { it.date to it.amount }

    private fun rule(
        pct: Int,
        roomTypeId: String? = null,
        from: String = "2026-09-01",
        to: String = "2026-12-31",
        active: Boolean = true,
    ) = SeasonalPriceRule.create(
        "s$pct$roomTypeId",
        "a1",
        "Season",
        roomTypeId,
        LocalDate.parse(from),
        LocalDate.parse(to),
        pct,
        active,
        start,
    )

    private fun failure(block: () -> Unit) = assertThrows(PricingFailure::class.java, block)

    @Test fun `every started hour is billed and the minimum is one hour`() {
        assertEquals(1, pricing.hours(window(Duration.ofMillis(1))))
        assertEquals(1, pricing.hours(window(Duration.ofHours(1))))
        assertEquals(2, pricing.hours(window(Duration.ofHours(1).plusMillis(1))))
        assertEquals(25, pricing.hours(window(Duration.ofHours(24).plusSeconds(1))))
    }

    @Test fun `check-out must be after check-in`() {
        for (checkOut in listOf(start, start.minusSeconds(1))) {
            val refused = failure { StayWindow(start, checkOut, zone) }
            assertEquals("checkOut", refused.params["field"])
            assertEquals("CHECK_OUT_MUST_BE_AFTER_CHECK_IN", refused.params["reason"])
        }
    }

    @Test fun `without a plan up to six hours sells by the hour and longer by the day`() {
        val six = quote(Duration.ofHours(6), null)
        assertEquals(RatePlan.HOUR, six.ratePlan)
        assertEquals(350_000, six.baseAmount)
        assertEquals(6, six.hours)
        assertEquals(0, six.nights)
        val justOver = quote(Duration.ofHours(6).plusMillis(1), null)
        assertEquals(RatePlan.DAY, justOver.ratePlan)
        assertEquals(1, justOver.nights)
        assertEquals(0, justOver.hours)
        assertEquals(500_000, justOver.baseAmount)
    }

    @Test fun `hour plan charges first hour plus extra hours and never rolls up to a day`() {
        assertEquals(100_000, quote(Duration.ofMinutes(20), RatePlan.HOUR).baseAmount)
        assertEquals(200_000, quote(Duration.ofHours(3), RatePlan.HOUR).baseAmount)
        val long = quote(Duration.ofHours(30), RatePlan.HOUR)
        assertEquals(1_550_000, long.baseAmount)
        assertEquals(30, long.hours)
        assertEquals(0, long.nights)
    }

    @Test fun `day plan charges every business date from check-in to check-out`() {
        val stay = superior("2026-10-10T10:00", "2026-10-12T12:00")
        assertEquals(2, stay.nights)
        assertEquals(0, stay.hours)
        assertEquals(900_000, stay.baseAmount)
        assertEquals(900_000, stay.roomTotal)
        assertEquals(dates("2026-10-10" to 450_000, "2026-10-11" to 450_000), stay.charged())
        // A walk-in before dawn sleeps the nights of its dates; arriving early is a surcharge, never a night.
        assertEquals(dates("2026-10-10" to 450_000, "2026-10-11" to 450_000), superior("2026-10-10T04:27", "2026-10-12T12:00").charged())
        // Leaving late is the late check-out surcharge, never another night.
        assertEquals(2, superior("2026-10-10T14:00", "2026-10-12T23:59").nights)
        assertEquals(3, superior("2026-10-10T14:00", "2026-10-13T00:00").nights)
    }

    @Test fun `a same-date day stay is one night and stays never count 24-hour blocks`() {
        val sameDate = superior("2026-10-10T08:00", "2026-10-10T20:00")
        assertEquals(1, sameDate.nights)
        assertEquals(dates("2026-10-10" to 450_000), sameDate.charged())
        assertEquals(1, quote(Duration.ofHours(1), RatePlan.DAY).nights)
        assertEquals(1, quote(Duration.ofHours(24), RatePlan.DAY).nights)
        assertEquals(1, quote(Duration.ofHours(24).plusMillis(1), RatePlan.DAY).nights)
    }

    @Test fun `overnight sells one night inside the hotel window`() {
        val night = superior("2026-10-10T22:30", "2026-10-11T11:00", RatePlan.OVERNIGHT)
        assertEquals(300_000, night.baseAmount)
        assertEquals(300_000, night.roomTotal)
        assertEquals(1, night.nights)
        assertEquals(0, night.hours)
        assertEquals(dates("2026-10-10" to 300_000), night.charged())
        // From the window start to its end the next day, both inclusive.
        assertEquals(1, superior("2026-10-10T22:00", "2026-10-11T12:00", RatePlan.OVERNIGHT).nights)
        // A stay starting after midnight but before the window end sleeps the night before.
        assertEquals(dates("2026-10-09" to 300_000), superior("2026-10-10T01:00", "2026-10-10T11:00", RatePlan.OVERNIGHT).charged())
    }

    @Test fun `overnight outside the window is rejected with the window`() {
        listOf(
            "2026-10-10T22:30" to "2026-10-13T11:00",
            "2026-10-10T09:00" to "2026-10-10T15:00",
            "2026-10-10T21:59" to "2026-10-11T11:00",
            "2026-10-10T22:30" to "2026-10-11T12:01",
            "2026-10-10T12:00" to "2026-10-10T23:00",
        ).forEach { (checkIn, checkOut) ->
            val rejected = failure { superior(checkIn, checkOut, RatePlan.OVERNIGHT) }
            assertEquals("PRICING_OVERNIGHT_OUT_OF_WINDOW", rejected.code, "$checkIn to $checkOut")
            assertEquals(mapOf("startTime" to "22:00", "endTime" to "12:00"), rejected.params)
        }
    }

    @Test fun `season dates follow the accommodation time zone`() {
        val rules = listOf(rule(20, from = "2026-10-01", to = "2026-10-01"))
        // 23:59:59 on 30/09 local sleeps the night of 30/09; one second later it is the night of 01/10.
        val before = StayWindow(Instant.parse("2026-09-30T16:59:59Z"), Instant.parse("2026-10-01T05:00:00Z"), zone)
        val after = StayWindow(Instant.parse("2026-09-30T17:00:00Z"), Instant.parse("2026-10-02T05:00:00Z"), zone)
        assertEquals(LocalDate.parse("2026-09-30"), before.checkInDate)
        assertEquals(LocalDate.parse("2026-10-01"), after.checkInDate)
        assertEquals(
            500_000,
            pricing
                .quote(before, listOf(StayRoom("rt-a", RatePlan.DAY)), rates, rules)
                .rooms
                .single()
                .roomTotal,
        )
        val priced = pricing.quote(after, listOf(StayRoom("rt-a", RatePlan.DAY)), rates, rules).rooms.single()
        assertEquals(500_000, priced.baseAmount)
        assertEquals(600_000, priced.roomTotal)
        assertEquals(20, priced.seasonPct)
    }

    @Test fun `a season covers the dates within its window, both ends inclusive`() {
        val season = rule(10, from = "2026-10-05", to = "2026-10-06")
        assertFalse(season.covers("rt-a", LocalDate.parse("2026-10-04")))
        assertTrue(season.covers("rt-a", LocalDate.parse("2026-10-05")))
        assertTrue(season.covers("rt-a", LocalDate.parse("2026-10-06")))
        assertFalse(season.covers("rt-a", LocalDate.parse("2026-10-07")))
        assertEquals(10, pricing.seasonPct(listOf(season), "rt-a", LocalDate.parse("2026-10-06")))
    }

    @Test fun `a season starting on the check-out date does not touch the stay`() {
        val newYear = listOf(rule(30, from = "2027-01-01", to = "2027-01-08"))
        val stay = superior("2026-12-27T14:00", "2027-01-01T12:00", rules = newYear)
        assertEquals(5, stay.nights)
        assertEquals(2_250_000, stay.roomTotal)
        assertEquals(0, stay.seasonPct)
        assertEquals(listOf(0), stay.dates.map { it.seasonPct }.distinct())
    }

    @Test fun `a season night is uplifted on its own and the room reports the effective percentage`() {
        val stay = superior("2026-10-10T14:00", "2026-10-21T12:00", rules = listOf(rule(50, from = "2026-10-15", to = "2026-10-15")))
        assertEquals(11, stay.nights)
        assertEquals(4_950_000, stay.baseAmount)
        assertEquals(10 * 450_000L + 675_000, stay.roomTotal)
        assertEquals(PricedDate(LocalDate.parse("2026-10-15"), 50, 675_000), stay.dates[5])
        assertEquals(10, stay.dates.count { it.amount == 450_000L })
        // 225,000 over 4,950,000 is 4.55%, rounded half up.
        assertEquals(5, stay.seasonPct)
        assertEquals(stay.roomTotal, stay.dates.sumOf { it.amount })
    }

    @Test fun `hour and overnight take the seasons of the date they are sold on`() {
        val rules = listOf(rule(20, from = "2026-10-10", to = "2026-10-10"))
        val hour = superior("2026-10-10T23:00", "2026-10-11T02:00", RatePlan.HOUR, rules)
        assertEquals(dates("2026-10-10" to 240_000), hour.charged())
        assertEquals(20, hour.seasonPct)
        val night = superior("2026-10-11T01:00", "2026-10-11T11:00", RatePlan.OVERNIGHT, rules)
        assertEquals(dates("2026-10-10" to 360_000), night.charged())
        assertEquals(0, superior("2026-10-11T14:00", "2026-10-11T16:00", RatePlan.HOUR, rules).seasonPct)
    }

    @Test fun `extending a priced stay quotes only the added dates`() {
        val season = listOf(rule(50, from = "2026-10-12", to = "2026-10-12"))
        val added = superior("2026-10-10T14:00", "2026-10-13T12:00", rules = season, pricedUntil = "2026-10-12T12:00")
        assertEquals(1, added.nights)
        assertEquals(450_000, added.baseAmount)
        assertEquals(675_000, added.roomTotal)
        assertEquals(50, added.seasonPct)
        assertEquals(listOf(PricedDate(LocalDate.parse("2026-10-12"), 50, 675_000)), added.dates)
        // A later departure on the same date adds no night.
        val sameDate = superior("2026-10-10T14:00", "2026-10-12T18:00", pricedUntil = "2026-10-12T12:00")
        assertEquals(0, sameDate.nights)
        assertEquals(0, sameDate.roomTotal)
        assertEquals(emptyList<PricedDate>(), sameDate.dates)
        // A same-date stay already charged its date.
        assertEquals(0, superior("2026-10-10T08:00", "2026-10-11T12:00", pricedUntil = "2026-10-10T20:00").nights)
    }

    @Test fun `an extended overnight adds day-priced nights after its one night`() {
        val added = superior("2026-10-10T22:30", "2026-10-12T12:00", RatePlan.OVERNIGHT, pricedUntil = "2026-10-11T11:00")
        assertEquals(RatePlan.OVERNIGHT, added.ratePlan)
        assertEquals(dates("2026-10-11" to 450_000), added.charged())
        val early = superior("2026-10-11T01:00", "2026-10-12T12:00", RatePlan.OVERNIGHT, pricedUntil = "2026-10-11T11:00")
        assertEquals(dates("2026-10-11" to 450_000), early.charged())
        // A second extension prices only the dates after the first one (B26: the overnight rate covers one night).
        val again = superior("2026-10-10T22:30", "2026-10-13T12:00", RatePlan.OVERNIGHT, pricedUntil = "2026-10-12T12:00")
        assertEquals(dates("2026-10-12" to 450_000), again.charged())
        val earlyAgain = superior("2026-10-11T01:00", "2026-10-13T12:00", RatePlan.OVERNIGHT, pricedUntil = "2026-10-12T12:00")
        assertEquals(dates("2026-10-12" to 450_000), earlyAgain.charged())
    }

    @Test fun `an extended hourly stay adds its extra hours`() {
        val added = superior("2026-10-10T14:00", "2026-10-10T19:00", RatePlan.HOUR, pricedUntil = "2026-10-10T17:00")
        assertEquals(2, added.hours)
        assertEquals(100_000, added.roomTotal)
        assertEquals(dates("2026-10-10" to 100_000), added.charged())
        val sameHour = superior("2026-10-10T14:00", "2026-10-10T16:30", RatePlan.HOUR, pricedUntil = "2026-10-10T16:10")
        assertEquals(emptyList<PricedDate>(), sameHour.dates)
    }

    @Test fun `an extension needs a plan and a priced check-out inside the stay`() {
        val noPlan = failure { superior("2026-10-10T14:00", "2026-10-13T12:00", null, pricedUntil = "2026-10-12T12:00") }
        assertEquals("ratePlan", noPlan.params["field"])
        val atCheckOut = failure { superior("2026-10-10T14:00", "2026-10-12T12:00", pricedUntil = "2026-10-12T12:00") }
        assertEquals("pricedUntil", atCheckOut.params["field"])
        val atCheckIn = failure { superior("2026-10-10T14:00", "2026-10-12T12:00", pricedUntil = "2026-10-10T14:00") }
        assertEquals("pricedUntil", atCheckIn.params["field"])
    }

    @Test fun `matching active seasons add up and skip other types and inactive rules`() {
        val rules = listOf(rule(20), rule(15, "rt-a"), rule(40, "rt-b"), rule(100, active = false))
        val room = quote(Duration.ofHours(3), RatePlan.HOUR, rules)
        assertEquals(35, room.seasonPct)
        assertEquals(270_000, room.roomTotal)
    }

    @Test fun `season rounding is half up on whole VND`() {
        assertEquals(149, pricing.applySeason(150, -1))
        assertEquals(248, pricing.applySeason(250, -1))
        assertEquals(2, pricing.applySeason(1, 50))
        assertEquals(1, pricing.applySeason(1, 49))
        assertEquals(1_000, pricing.applySeason(1_000, 0))
    }

    @Test fun `stacked discounts below minus one hundred percent floor at zero`() {
        assertEquals(0, pricing.applySeason(1_000, -150))
        assertEquals(0, pricing.applySeason(1_000, -100))
        val room = quote(Duration.ofHours(3), RatePlan.HOUR, listOf(rule(-90), rule(-90, "rt-a")))
        assertEquals(-180, room.seasonPct)
        assertEquals(0, room.roomTotal)
    }

    @Test fun `a multi-room stay sums totals and reports the longest room`() {
        val stay =
            pricing.quote(
                StayWindow(at("2026-09-30T22:00"), at("2026-10-01T06:00"), zone),
                listOf(StayRoom("rt-a", RatePlan.HOUR), StayRoom("rt-b", null), StayRoom("rt-a", RatePlan.OVERNIGHT)),
                rates,
                emptyList(),
                overnight,
            )
        assertEquals(listOf(450_000L, 800_000L, 300_000L), stay.rooms.map { it.roomTotal })
        assertEquals(1_550_000, stay.subtotal)
        assertEquals(1, stay.nights)
        assertEquals(8, stay.hours)
        assertEquals(1_550_000, stay.total)
    }

    @Test fun `unpriced room types and room counts are rejected`() {
        val missing = failure { pricing.quote(window(Duration.ofHours(2)), listOf(StayRoom("rt-x", null)), rates, emptyList()) }
        assertEquals("PRICING_RATE_MISSING", missing.code)
        assertEquals(mapOf("roomTypeId" to "rt-x"), missing.params)
        assertEquals("rooms", failure { pricing.quote(window(Duration.ofHours(2)), emptyList(), rates, emptyList()) }.params["field"])
        val tooMany = List(StayPricing.MAX_ROOMS + 1) { StayRoom("rt-a", null) }
        assertEquals("rooms", failure { pricing.quote(window(Duration.ofHours(2)), tooMany, rates, emptyList()) }.params["field"])
        assertEquals("roomTypeId", failure { StayRoom(" ", null) }.params["field"])
    }

    @Test fun `overflow is an input error on amount`() {
        val huge = mapOf("rt-a" to RoomRatePrices(0, 0, 100_000_000_000, 0))
        val stay = StayWindow(start, start.plus(Duration.ofHours(100_000_000)), zone)
        val overflow = failure { pricing.quote(stay, listOf(StayRoom("rt-a", RatePlan.HOUR)), huge, emptyList()) }
        assertEquals("PRICING_INVALID_INPUT", overflow.code)
        assertEquals("amount", overflow.params["field"])
    }

    @Test fun `half-up rounding matches JavaScript Math round on exact integers`() {
        assertEquals(1, PricingArithmetic.roundHalfUp(5, 10))
        assertEquals(0, PricingArithmetic.roundHalfUp(4, 10))
        assertEquals(2, PricingArithmetic.roundHalfUp(15, 10))
        assertEquals(0, PricingArithmetic.roundHalfUp(-5, 10))
        assertEquals(-1, PricingArithmetic.roundHalfUp(-15, 10))
        assertEquals(-2, PricingArithmetic.roundHalfUp(-16, 10))
        assertEquals("amount", failure { PricingArithmetic.roundHalfUp(Long.MAX_VALUE, 1) }.params["field"])
        assertEquals("amount", failure { PricingArithmetic.times(Long.MAX_VALUE, 2) }.params["field"])
        assertEquals("amount", failure { PricingArithmetic.plus(Long.MAX_VALUE, 1) }.params["field"])
    }

    @Test fun `rates and season rules validate their bounds`() {
        assertEquals("priceDay", failure { RoomRatePrices(-1, 0, 0, 0) }.params["field"])
        assertEquals("priceOvernight", failure { RoomRatePrices(0, 0, 0, 100_000_000_001) }.params["field"])
        assertEquals("name", failure { rule(10).revise("A", null, LocalDate.MIN, LocalDate.MIN, 0, true, start) }.params["field"])
        assertEquals("deltaPct", failure { rule(-91) }.params["field"])
        assertEquals("deltaPct", failure { rule(501) }.params["field"])
        assertEquals("toDate", failure { rule(10, from = "2026-10-02", to = "2026-10-01") }.params["field"])
        assertEquals(-90, rule(-90).deltaPct)
        assertEquals(500, rule(500).deltaPct)
        assertEquals("Season", rule(10).revise("  Season  ", null, LocalDate.MIN, LocalDate.MIN, 0, true, start).name)
    }

    @Test fun `the quote adds VAT like the folio does, room by room and on the discount`() {
        val rooms =
            listOf(
                RoomQuote("rt-1", RatePlan.DAY, 1, 0, 500_005, 0, 500_005, emptyList()),
                RoomQuote("rt-2", RatePlan.DAY, 1, 0, 300_006, 0, 300_006, emptyList()),
            )
        val quote = StayQuote(rooms, 800_011, vatPercent = 8).discounted("SUMMER", 50_007)
        assertEquals(750_004, quote.total)
        assertEquals(40_000 + 24_000 - 4_001, quote.vat)
        assertEquals(0, quote.copy(vatPercent = 0).vat)
    }

    @Test fun `a day stay arriving before the business-day close starts on the previous business date`() {
        val closes = LocalTime.of(6, 0)

        fun day(
            checkIn: String,
            checkOut: String,
        ) = pricing
            .quote(
                StayWindow(at(checkIn), at(checkOut), zone, closes),
                listOf(StayRoom("superior", RatePlan.DAY)),
                rates,
                emptyList(),
                overnight,
            ).rooms
            .single()
        // A walk-in at 02:00 on 24/10 leaving at noon is the night of 23/10, one night.
        assertEquals(dates("2026-10-23" to 450_000), day("2026-10-24T02:00", "2026-10-24T12:00").charged())
        // Staying on to the 25th adds the night of 24/10.
        assertEquals(
            dates("2026-10-23" to 450_000, "2026-10-24" to 450_000),
            day("2026-10-24T02:00", "2026-10-25T12:00").charged(),
        )
        // From the close on, it is the new business date.
        assertEquals(dates("2026-10-24" to 450_000), day("2026-10-24T06:00", "2026-10-25T12:00").charged())
        assertEquals(LocalDate.parse("2026-10-23"), StayWindow(at("2026-10-24T05:59:59"), at("2026-10-24T12:00"), zone, closes).checkInDate)
        // The default close at midnight keeps calendar dates.
        assertEquals(LocalDate.parse("2026-10-24"), StayWindow(at("2026-10-24T02:00"), at("2026-10-24T12:00"), zone).checkInDate)
    }

    @Test fun `early hours of an hourly package use its extra-hour price and season and cap at the package`() {
        val stay = StayWindow(at("2026-10-10T14:00"), at("2026-10-10T17:00"), zone)
        // Three hours: 100,000 first + 2 x 50,000 extra.
        assertEquals(EarlyHoursPrice(100_000, 200_000), pricing.earlyHours("superior", superior, stay, 2, emptyList()))
        val season = listOf(rule(10, "superior"))
        assertEquals(EarlyHoursPrice(110_000, 220_000), pricing.earlyHours("superior", superior, stay, 2, season))
    }
}
