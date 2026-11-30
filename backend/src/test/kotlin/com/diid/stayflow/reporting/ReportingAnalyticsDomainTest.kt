package com.diid.stayflow.reporting

import com.diid.stayflow.reporting.domain.exception.ReportingFailure
import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.CashHourFact
import com.diid.stayflow.reporting.domain.model.CashUnit
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.model.StayGuestFact
import com.diid.stayflow.reporting.domain.service.AnalyticsShares
import com.diid.stayflow.reporting.domain.service.CashAnalyticsCalculator
import com.diid.stayflow.reporting.domain.service.DemandAnalyticsCalculator
import com.diid.stayflow.reporting.domain.service.GuestAnalyticsCalculator
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class ReportingAnalyticsDomainTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val hotel = ReportingAccommodation("hotel-a", zone, native = true)
    private val today = LocalDate.parse("2026-11-02")
    private val now = at("2026-11-02", 12)

    /** 90 dates ending today at 23:59, the page's default. */
    private val period = range("2026-08-05", "2026-11-02")

    private fun at(
        date: String,
        hour: Int = 14,
        minute: Int = 0,
    ): Instant =
        LocalDate
            .parse(date)
            .atTime(hour, minute)
            .atZone(zone)
            .toInstant()

    /** Whole hotel dates: from 00:00 of [from] to 23:59 of [to]. */
    private fun range(
        from: String,
        to: String,
    ) = AnalyticsPeriod.of(at(from, 0), at(to, 23, 59), hotel, at("2026-11-02", 12))

    private fun arrival(
        id: String,
        status: String = "CHECKED_OUT",
        source: String = "DIRECT",
        created: String = "2026-10-01",
        checkIn: String = "2026-10-05",
        nights: Int = 2,
        desk: Boolean = false,
    ) = StayArrivalFact(id, desk, status, source, at(created), at(checkIn), nights)

    private fun guest(
        stay: String,
        nationality: String? = "VN",
        birthYear: Int? = 1990,
        gender: String? = "female",
        ageGroup: String = "ADULT",
    ) = StayGuestFact(stay, ageGroup, gender, birthYear, nationality)

    private fun failure(
        from: Instant?,
        to: Instant?,
    ) = assertThrows(ReportingFailure::class.java) { AnalyticsPeriod.of(from, to, hotel, now) }

    @Test
    fun `a period is the picked minutes in the hotel clock and the span of the same length right before`() {
        // 90 dates, today to its last minute: the span ends one minute after 23:59.
        assertEquals(at("2026-08-05", 0), period.current.from)
        assertEquals(at("2026-11-03", 0), period.current.until)
        assertEquals(at("2026-11-02", 23, 59), period.to)
        assertEquals(LocalDate.parse("2026-08-05"), period.firstDate)
        assertEquals(LocalDate.parse("2026-11-02"), period.lastDate)
        assertEquals(90, period.dates.size)
        // The 90 days before them: 2026-05-07 to 2026-08-04, ending at the minute the current span starts.
        assertEquals(at("2026-05-07", 0), period.previous.from)
        assertEquals(period.current.from, period.previous.until)
        assertEquals(at("2026-08-04", 23, 59), period.previousTo)
        assertEquals(period.current.length, period.previous.length)

        // Seconds are dropped: the span is whole minutes and `to` is included.
        val minute = AnalyticsPeriod.of(at("2026-11-02", 9, 30).plusSeconds(40), at("2026-11-02", 10, 15).plusSeconds(59), hotel, now)
        assertEquals(at("2026-11-02", 9, 30), minute.current.from)
        assertEquals(at("2026-11-02", 10, 16), minute.current.until)
        assertEquals(at("2026-11-02", 8, 44), minute.previous.from)
    }

    @Test
    fun `a period is read in the hotel zone, not in UTC`() {
        // 17:30Z on 1 November is 00:30 on 2 November in Hà Nội: the span touches only that date.
        val late = AnalyticsPeriod.of(Instant.parse("2026-11-01T17:30:00Z"), Instant.parse("2026-11-02T03:00:00Z"), hotel, now)
        assertEquals(listOf(LocalDate.parse("2026-11-02")), late.dates)
        val utc = ReportingAccommodation("hotel-u", ZoneId.of("UTC"), native = true)
        val same = AnalyticsPeriod.of(Instant.parse("2026-11-01T17:30:00Z"), Instant.parse("2026-11-02T03:00:00Z"), utc, now)
        assertEquals(listOf(LocalDate.parse("2026-11-01"), LocalDate.parse("2026-11-02")), same.dates)
    }

    @Test
    fun `the range must run forward, end no later than today and cover at most a year`() {
        assertEquals(AnalyticsPeriod.RANGE_ORDER, failure(at("2026-11-02", 10), at("2026-11-02", 10)).code)
        assertEquals(AnalyticsPeriod.RANGE_ORDER, failure(at("2026-11-02", 10), at("2026-11-01", 10)).code)
        // The same minute with different seconds is still no span.
        assertEquals(AnalyticsPeriod.RANGE_ORDER, failure(at("2026-11-02", 10).plusSeconds(5), at("2026-11-02", 10).plusSeconds(50)).code)

        // Later hours of today are fine (a range ending "today" ends at 23:59), a later date is not.
        AnalyticsPeriod.of(at("2026-11-01", 0), at("2026-11-02", 23, 59), hotel, now)
        val future = failure(at("2026-11-01", 0), at("2026-11-03", 0))
        assertEquals(AnalyticsPeriod.RANGE_FUTURE, future.code)
        assertEquals("to", future.params["field"])
        // Today in Hà Nội, not in UTC: 18:00Z on 2 November is already 3 November there.
        assertEquals(AnalyticsPeriod.RANGE_FUTURE, failure(at("2026-11-01", 0), Instant.parse("2026-11-02T18:00:00Z")).code)

        // 366 dates are a year (a leap one included); 367 are too many.
        assertEquals(366, AnalyticsPeriod.of(at("2025-11-02", 0), at("2026-11-02", 23, 59), hotel, now).dates.size)
        val tooLong = failure(at("2025-11-01", 0), at("2026-11-02", 23, 59))
        assertEquals(AnalyticsPeriod.RANGE_TOO_LONG, tooLong.code)
        assertEquals(366L, tooLong.params["maxDays"])
        assertEquals("REPORTING_INVALID_INPUT", failure(null, at("2026-11-02", 10)).code)
        assertEquals("REPORTING_INVALID_INPUT", failure(at("2026-11-02", 10), null).code)
    }

    @Test
    fun `whole dates widen the span to the dates it touches and keep a previous span of the same length`() {
        val partial = AnalyticsPeriod.of(at("2026-10-30", 15, 20), at("2026-11-01", 9, 5), hotel, now).wholeDates()
        assertEquals(at("2026-10-30", 0), partial.current.from)
        assertEquals(at("2026-11-02", 0), partial.current.until)
        assertEquals(listOf("2026-10-30", "2026-10-31", "2026-11-01").map(LocalDate::parse), partial.dates)
        assertEquals(at("2026-10-27", 0), partial.previous.from)
        assertEquals(partial.current.from, partial.previous.until)
    }

    @Test
    fun `shares add up to exactly 100 and leave out parts with nothing`() {
        val thirds = AnalyticsShares.of(mapOf("a" to 1L, "b" to 1L, "c" to 1L, "d" to 0L))
        assertEquals(listOf("a", "b", "c"), thirds.map { it.key })
        assertEquals(100, thirds.sumOf { it.percent })
        assertEquals(listOf(34, 33, 33), thirds.map { it.percent })
        assertTrue(AnalyticsShares.of(emptyMap()).isEmpty())

        // An ordered scale keeps its empty steps in place, but still gives nothing when nothing was counted at all.
        val scale = listOf(Triple("low", 0L, null), Triple("mid", 3L, null), Triple("high", 1L, null))
        assertEquals(listOf("low", "mid", "high"), AnalyticsShares.of(scale, keepEmpty = true).map { it.key })
        assertEquals(listOf(0, 75, 25), AnalyticsShares.of(scale, keepEmpty = true).map { it.percent })
        assertTrue(AnalyticsShares.of(listOf(Triple("low", 0L, null)), keepEmpty = true).isEmpty())

        val top =
            AnalyticsShares.top(
                mapOf("VN" to 50L, "US" to 20L, "FR" to 10L, "UK" to 10L, "IN" to 5L, "JP" to 3L, "KR" to 2L),
                5,
                "OTHER",
            )
        assertEquals(listOf("VN", "US", "FR", "UK", "IN", "OTHER"), top.map { it.key })
        assertEquals(5L, top.last().count)
        assertEquals(100, top.sumOf { it.percent })
    }

    @Test
    fun `a period with fewer than 20 decided bookings keeps its figures but gets no notices`() {
        val arrivals = (1..19).map { arrival("b$it") } + arrival("held", status = "CONFIRMED")
        val guests = arrivals.map { guest(it.stayId) }
        // The figures stay, only the notices are withheld.
        val result = GuestAnalyticsCalculator.analytics(hotel, period, arrivals, guests, emptyList(), emptyList())
        assertFalse(result.enough)
        assertEquals(19, result.bookings)
        assertEquals(listOf("VN"), result.nationalities.map { it.key })
        assertEquals(listOf("DIRECT"), result.sources.map { it.key })
        assertTrue(result.notices.isEmpty())

        val enough = GuestAnalyticsCalculator.analytics(hotel, period, arrivals + arrival("b20"), emptyList(), emptyList(), emptyList())
        assertTrue(enough.enough)
        assertEquals(20, enough.bookings)
    }

    @Test
    fun `cancelled and no-show bookings count as decided but never enter the guest mix`() {
        val stays = (1..20).map { arrival("s$it", source = if (it <= 15) "DIRECT" else "ZALO") }
        val unused = listOf(arrival("c1", "CANCELLED", "BOOKING_COM"), arrival("n1", "NO_SHOW", "BOOKING_COM"))
        val guests = stays.map { guest(it.stayId) } + unused.map { guest(it.stayId, nationality = "US") }
        val result = GuestAnalyticsCalculator.analytics(hotel, period, stays + unused, guests, emptyList(), emptyList())
        assertEquals(22, result.bookings)
        assertEquals(listOf("DIRECT", "ZALO"), result.sources.map { it.key })
        assertEquals(listOf(75, 25), result.sources.map { it.percent })
        assertEquals(listOf("VN"), result.nationalities.map { it.key })
    }

    @Test
    fun `age comes from the birth year at the stay, children without one are under 18 and unknown adults are left out`() {
        val stays = (1..20).map { arrival("s$it") }
        val guests =
            listOf(
                guest("s1", birthYear = 2010),
                guest("s2", birthYear = 2005),
                guest("s3", birthYear = 1990),
                guest("s4", birthYear = 1975),
                guest("s5", birthYear = 1950),
                guest("s6", birthYear = null, ageGroup = "CHILD"),
                guest("s7", birthYear = null),
            )
        val bands = GuestAnalyticsCalculator.analytics(hotel, period, stays, guests, emptyList(), emptyList()).ageBands
        assertEquals(listOf("UNDER_18", "A18_29", "A30_44", "A45_59", "A60_PLUS"), bands.map { it.key })
        assertEquals(listOf(2L, 1L, 1L, 1L, 1L), bands.map { it.count })
        assertEquals(100, bands.sumOf { it.percent })
    }

    @Test
    fun `a foreign nationality that stays at least one and a half times as long as home guests is noticed`() {
        val home = (1..10).map { arrival("h$it", nights = 2) }
        val foreign = (1..10).map { arrival("f$it", nights = 4) }
        val guests = home.map { guest(it.stayId, "VN") } + foreign.map { guest(it.stayId, "US") }
        val result = GuestAnalyticsCalculator.analytics(hotel, period, home + foreign, guests, emptyList(), emptyList())
        val longer = result.notices.single { it.code == "GUEST_LONGER_STAY" }
        assertEquals("US", longer.params["nationality"])
        assertEquals("2.0", longer.params["ratio"].toString())

        val similar = (1..10).map { arrival("g$it", nights = 2) }
        val none =
            GuestAnalyticsCalculator.analytics(
                hotel,
                period,
                home + similar,
                home.map { guest(it.stayId, "VN") } + similar.map { guest(it.stayId, "US") },
                emptyList(),
                emptyList(),
            )
        assertTrue(none.notices.none { it.code == "GUEST_LONGER_STAY" })
    }

    @Test
    fun `a notice about small or large parties needs ten stays with declared guests`() {
        val stays = (1..20).map { arrival("s$it") }
        val few = (1..5).flatMap { listOf(guest("s$it")) }
        assertTrue(
            GuestAnalyticsCalculator.analytics(hotel, period, stays, few, emptyList(), emptyList()).notices.none {
                it.code.endsWith("_PARTIES")
            },
        )

        val pairs = (1..14).flatMap { listOf(guest("s$it"), guest("s$it")) } + (15..20).flatMap { id -> List(3) { guest("s$id") } }
        val small =
            GuestAnalyticsCalculator.analytics(hotel, period, stays, pairs, emptyList(), emptyList()).notices.single {
                it.code.endsWith("_PARTIES")
            }
        assertEquals("GUEST_SMALL_PARTIES", small.code)
        assertEquals(70, small.params["percent"])
    }

    @Test
    fun `lead time counts whole hotel days from booking to arrival and a desk stay is the same day`() {
        // Booked at 23:30 on 1 October in Hà Nội (16:30Z) for check-in at 14:00 on 2 October: one day ahead, not zero.
        val lateNight = StayArrivalFact("late", false, "CHECKED_OUT", "DIRECT", Instant.parse("2026-10-01T16:30:00Z"), at("2026-10-02"), 1)
        assertEquals(1, DemandAnalyticsCalculator.leadDays(hotel, lateNight))
        assertEquals(
            0,
            DemandAnalyticsCalculator.leadDays(hotel, arrival("d", desk = true, created = "2026-09-01", checkIn = "2026-10-02")),
        )
        assertEquals(0, DemandAnalyticsCalculator.leadDays(hotel, arrival("x", created = "2026-10-09", checkIn = "2026-10-05")))

        val shares = DemandAnalyticsCalculator.leadShares(listOf(0, 1, 3, 4, 7, 8, 30, 31, 90, 90))
        assertEquals(listOf("SAME_DAY", "DAYS_1_3", "DAYS_4_7", "DAYS_8_30", "OVER_30"), shares.map { it.key })
        assertEquals(listOf(1L, 2L, 2L, 2L, 3L), shares.map { it.count })
        assertEquals(100, shares.sumOf { it.percent })
    }

    @Test
    fun `the heatmap is the reports occupancy by month and weekday`() {
        val days = range("2026-10-02", "2026-10-31").dates
        // 10 rooms on sale every day; Fridays and Saturdays sell 9, the others 3.
        val occupancy =
            days.map {
                OccupancyDayFact(
                    it,
                    if (it.dayOfWeek == DayOfWeek.FRIDAY ||
                        it.dayOfWeek == DayOfWeek.SATURDAY
                    ) {
                        9
                    } else {
                        3
                    },
                    0,
                )
            }
        val available = days.associateWith { 10L }
        val month = DemandAnalyticsCalculator.heatmap(range("2026-10-02", "2026-10-31"), occupancy, available)
        assertEquals(listOf("2026-10"), month.map { it.month })
        assertEquals(listOf(30, 30, 30, 30, 90, 90, 30), month.single().cells)

        val some =
            DemandAnalyticsCalculator.heatmap(
                range("2026-10-02", "2026-10-31"),
                occupancy,
                days.associateWith { null },
            )
        assertTrue(some.isEmpty())
    }

    @Test
    fun `demand notices state only what the numbers show`() {
        val p = range("2026-10-02", "2026-10-31")
        val dates = p.dates
        val weekendBusy =
            dates.map {
                OccupancyDayFact(
                    it,
                    if (it.dayOfWeek == DayOfWeek.FRIDAY ||
                        it.dayOfWeek == DayOfWeek.SATURDAY
                    ) {
                        8
                    } else {
                        4
                    },
                    0,
                )
            }
        val available = dates.associateWith { 10L }
        val stays = (1..18).map { arrival("s$it", created = "2026-09-25", checkIn = "2026-10-05") }
        val unused = listOf(arrival("c1", "CANCELLED"), arrival("c2", "NO_SHOW"))
        val types = listOf(RoomTypeNightsFact("rt-1", 30, 0), RoomTypeNightsFact("rt-2", 10, 0))
        val names = listOf(RoomTypeFact("rt-1", "Deluxe"), RoomTypeFact("rt-2", "Standard"))
        val result = DemandAnalyticsCalculator.analytics(hotel, p, stays + unused, weekendBusy, available, types, names)
        assertTrue(result.enough)
        assertEquals(
            listOf("DEMAND_WEEKEND_BUSIER", "DEMAND_LEAD_TIME", "DEMAND_CANCELLED"),
            result.notices.map { it.code },
        )
        assertEquals(100, result.notices[0].params["percent"])
        assertEquals(10, result.notices[1].params["days"])
        assertEquals(10, result.notices[2].params["percent"])
        assertEquals(listOf("Deluxe", "Standard"), result.roomTypes.map { it.label })
        assertEquals(listOf(75, 25), result.roomTypes.map { it.percent })

        val flat = dates.map { OccupancyDayFact(it, 4, 0) }
        val quiet =
            DemandAnalyticsCalculator.analytics(
                hotel,
                p,
                stays + listOf(arrival("s19"), arrival("s20")),
                flat,
                available,
                types,
                names,
            )
        assertEquals(listOf("DEMAND_LEAD_TIME", "DEMAND_TOP_ROOM_TYPE"), quiet.notices.map { it.code })
    }

    private fun cash(
        date: String,
        direction: String,
        group: String,
        amount: Long,
        method: String = "CASH",
        entries: Long = 1,
        hour: Int = 10,
    ) = CashHourFact(at(date, hour), direction, group, method, amount, entries)

    @Test
    fun `cash totals come from the book, a refund is money out and weeks run Monday to Sunday clipped to the period`() {
        // 2026-11-02 is a Monday; a 30-day period ends on it, so it starts on Saturday 2026-10-04.
        val p = range("2026-09-03", "2026-11-02")
        val hours =
            listOf(
                cash("2026-10-04", "IN", "ROOM_PAYMENT", 1_000_000, "BANK_TRANSFER", 10),
                cash("2026-10-05", "IN", "SERVICE", 200_000, "CASH", 5),
                cash("2026-10-06", "OUT", "SUPPLIER", 300_000, entries = 3),
                cash("2026-10-20", "OUT", "REFUND", 100_000, entries = 1),
                cash("2026-11-02", "IN", "DEPOSIT", 500_000, "CARD", 2),
            )
        val result = CashAnalyticsCalculator.analytics(p, hours, emptyList(), emptyList(), today)
        assertTrue(result.enough)
        assertEquals(CashUnit.WEEK, result.unit)
        assertEquals(1_700_000, result.income)
        assertEquals(400_000, result.expense)
        val weeks = result.buckets.map { "${hotelDate(it.from)}..${hotelDate(it.until.minusSeconds(1))}" }
        // The first week starts on Thursday 3 September (cut), the last is Monday 2 November alone.
        assertEquals("2026-09-03..2026-09-06", weeks.first())
        assertEquals(
            listOf(
                "2026-09-28..2026-10-04",
                "2026-10-05..2026-10-11",
                "2026-10-12..2026-10-18",
                "2026-10-19..2026-10-25",
                "2026-10-26..2026-11-01",
                "2026-11-02..2026-11-02",
            ),
            weeks.takeLast(6),
        )
        assertEquals(1_000_000, result.buckets[weeks.indexOf("2026-09-28..2026-10-04")].income)
        assertEquals(200_000, result.buckets[weeks.indexOf("2026-10-05..2026-10-11")].income)
        assertEquals(300_000, result.buckets[weeks.indexOf("2026-10-05..2026-10-11")].expense)
        assertEquals(100_000, result.buckets[weeks.indexOf("2026-10-19..2026-10-25")].expense)
        assertEquals(500_000, result.buckets.last().income)
        assertEquals(listOf("SUPPLIER", "OTHER"), result.expenses.map { it.key })
        assertEquals(listOf(75, 25), result.expenses.map { it.percent })
        assertEquals(listOf("CASH", "BANK_TRANSFER", "CARD"), result.methods.map { it.key })
    }

    private fun hotelDate(instant: Instant) = instant.atZone(zone).toLocalDate().toString()

    @Test
    fun `the chart bar is an hour up to two days, a day up to 31 dates and a week beyond`() {
        assertEquals(CashUnit.HOUR, CashAnalyticsCalculator.unit(range("2026-11-02", "2026-11-02")))
        assertEquals(CashUnit.HOUR, CashAnalyticsCalculator.unit(range("2026-11-01", "2026-11-02")))
        assertEquals(CashUnit.DAY, CashAnalyticsCalculator.unit(range("2026-10-30", "2026-11-02")))
        assertEquals(CashUnit.DAY, CashAnalyticsCalculator.unit(range("2026-10-03", "2026-11-02")))
        assertEquals(CashUnit.WEEK, CashAnalyticsCalculator.unit(range("2026-10-02", "2026-11-02")))
        // Two days from the middle of the afternoon are still within 48 hours.
        assertEquals(
            CashUnit.HOUR,
            CashAnalyticsCalculator.unit(AnalyticsPeriod.of(at("2026-10-31", 15), at("2026-11-02", 14, 59), hotel, now)),
        )
    }

    @Test
    fun `a short period is drawn by the hour of the hotel clock and a line counts in the hour it was entered`() {
        val day = range("2026-11-02", "2026-11-02")
        val hours =
            listOf(
                cash("2026-11-02", "IN", "ROOM_PAYMENT", 700_000, hour = 0),
                cash("2026-11-02", "IN", "SERVICE", 100_000, hour = 14),
                cash("2026-11-02", "OUT", "SUPPLIER", 50_000, hour = 14),
                cash("2026-11-02", "IN", "SERVICE", 30_000, hour = 23),
            )
        val result = CashAnalyticsCalculator.analytics(day, hours, emptyList(), emptyList(), today)
        assertEquals(CashUnit.HOUR, result.unit)
        assertEquals(24, result.buckets.size)
        assertEquals(at("2026-11-02", 0), result.buckets.first().from)
        assertEquals(at("2026-11-02", 1), result.buckets.first().until)
        assertEquals(700_000, result.buckets[0].income)
        assertEquals(100_000, result.buckets[14].income)
        assertEquals(50_000, result.buckets[14].expense)
        assertEquals(30_000, result.buckets[23].income)
        assertEquals(0, result.buckets[5].income + result.buckets[5].expense)
        assertEquals(830_000, result.buckets.sumOf { it.income })

        // The first and the last hour are whole hours even when the picked minutes cut them.
        val cut = AnalyticsPeriod.of(at("2026-11-02", 9, 30), at("2026-11-02", 11, 15), hotel, now)
        val bars = CashAnalyticsCalculator.buckets(cut, CashUnit.HOUR, listOf(cash("2026-11-02", "IN", "SERVICE", 10, hour = 9)))
        assertEquals(listOf(at("2026-11-02", 9), at("2026-11-02", 10), at("2026-11-02", 11)), bars.map { it.from })
        assertEquals(10, bars.first().income)
    }

    @Test
    fun `days are cut to the period and a day without lines is still a bar`() {
        val p = AnalyticsPeriod.of(at("2026-10-30", 15), at("2026-11-02", 9, 30), hotel, now)
        val bars = CashAnalyticsCalculator.buckets(p, CashUnit.DAY, listOf(cash("2026-10-31", "IN", "SERVICE", 40, hour = 8)))
        assertEquals(4, bars.size)
        assertEquals(at("2026-10-30", 15), bars[0].from)
        assertEquals(at("2026-10-31", 0), bars[0].until)
        assertEquals(40, bars[1].income)
        assertEquals(0, bars[2].income)
        assertEquals(p.current.until, bars.last().until)
    }

    @Test
    fun `a period with fewer than 20 cash book lines keeps its figures but gets no notices`() {
        val result =
            CashAnalyticsCalculator.analytics(
                period,
                listOf(cash("2026-10-04", "IN", "ROOM_PAYMENT", 1_000_000, entries = 19)),
                emptyList(),
                listOf(DebtFact("AR", "A", 500, 100, 400, "D0_30", null)),
                today,
            )
        assertFalse(result.enough)
        assertEquals(1_000_000, result.income)
        assertEquals(CashUnit.WEEK, result.unit)
        assertTrue(result.buckets.isNotEmpty())
        assertEquals(listOf("CASH"), result.methods.map { it.key })
        assertTrue(result.notices.isEmpty())
    }

    @Test
    fun `cash notices compare money out with the period before and read the open debts`() {
        val before = listOf(cash("2026-08-10", "OUT", "SUPPLIER", 1_000_000, entries = 5), cash("2026-08-11", "OUT", "SALARY", 1_000_000))
        val now =
            listOf(
                cash("2026-10-10", "OUT", "SUPPLIER", 1_500_000, entries = 5),
                cash("2026-10-11", "OUT", "SALARY", 1_050_000),
                cash("2026-10-12", "IN", "ROOM_PAYMENT", 9_000_000, entries = 20),
            )
        val debts =
            listOf(
                DebtFact("AR", "A", 500, 100, 400, "D0_30", null),
                DebtFact("AR", "B", 100, 0, 100, "D0_30", null),
                DebtFact("AP", "C", 300, 0, 300, "D0_30", today.plusDays(6)),
                DebtFact("AP", "D", 200, 0, 200, "D0_30", today.minusDays(3)),
                DebtFact("AP", "E", 900, 0, 900, "D0_30", today.plusDays(7)),
                DebtFact("AP", "F", 900, 0, 900, "D0_30", null),
            )
        val result = CashAnalyticsCalculator.analytics(period, now, before, debts, today)
        assertEquals(listOf("CASH_OUT_UP", "CASH_RECEIVABLE_OPEN", "CASH_PAYABLE_DUE_SOON"), result.notices.map { it.code })
        assertEquals(28, result.notices[0].params["percent"])
        assertEquals("SUPPLIER", result.notices[0].params["cause"])
        assertEquals(500L, result.notices[1].params["amount"])
        assertEquals(500L, result.notices[2].params["amount"])

        val calm =
            CashAnalyticsCalculator.analytics(
                period,
                now.map {
                    if (it.direction ==
                        "OUT"
                    ) {
                        it.copy(amount = it.amount / 2)
                    } else {
                        it
                    }
                },
                before,
                emptyList(),
                today,
            )
        assertEquals("CASH_OUT_DOWN", calm.notices.single().code)
        assertNull(calm.notices.single().params["cause"])
    }
}
