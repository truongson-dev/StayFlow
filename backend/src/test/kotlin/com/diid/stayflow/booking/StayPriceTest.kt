package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayPrice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.LocalDate

class StayPriceTest {
    private val first = LocalDate.of(2026, 10, 21)
    private val dates = listOf(PricedDate(first, 100), PricedDate(first.plusDays(1), 200), PricedDate(first.plusDays(2), 300))
    private val price = StayPrice(RatePlan.DAY, 600, 600, dates)

    @Test fun `departure on the arrival day retains one sold night`() {
        val changed = price.departing(first)
        assertEquals(StayPrice(RatePlan.DAY, 200, 100, dates.take(1)), changed)
        assertEquals(600L, price.total)
        assertEquals(3, price.dates.size)
    }

    @Test fun `early departure retains actual seasonal night prices instead of an average`() {
        val changed = price.departing(first.plusDays(2))
        assertEquals(300L, changed.total)
        assertEquals(400L, changed.baseAmount)
        assertEquals(dates.take(2), changed.dates)
        assertEquals(changed, changed.departing(first.plusDays(2)))
    }

    @Test fun `hourly and legacy unsplit prices do not invent nightly deductions`() {
        val hourly = price.copy(ratePlan = RatePlan.HOUR)
        val legacy = price.copy(dates = emptyList())
        assertEquals(hourly, hourly.departing(first))
        assertEquals(legacy, legacy.departing(first))
        assertEquals(price, price.departing(first.plusDays(3)))
        assertEquals(price, price.departing(first.plusDays(30)))
    }

    @Test fun `large valid base prices prorate without overflowing an intermediate multiplication`() {
        val large = price.copy(baseAmount = Long.MAX_VALUE)
        assertEquals(
            Long.MAX_VALUE
                .toBigInteger()
                .multiply(2.toBigInteger())
                .divide(3.toBigInteger())
                .longValueExact(),
            large.departing(first.plusDays(2)).baseAmount,
        )
    }

    @Test fun `extension preserves accepted nights and room attribution without changing its source`() {
        val hosted = price.copy(dates = dates.map { it.copy(roomId = "old-room", roomTypeId = "old-type") })
        val added = PricedDate(first.plusDays(3), 400, "new-room", "new-type")
        val result = hosted.extended(400, 400, listOf(added))
        assertEquals(1000L, result.total)
        assertEquals(1000L, result.baseAmount)
        assertEquals(hosted.dates + added, result.dates)
        assertEquals(dates.map { it.copy(roomId = "old-room", roomTypeId = "old-type") }, hosted.dates)
    }

    @Test fun `extension refuses an unrepresentable total instead of wrapping into credit`() {
        assertThrows(ArithmeticException::class.java) { price.copy(total = Long.MAX_VALUE).extended(0, 1, emptyList()) }
        assertThrows(ArithmeticException::class.java) { price.copy(baseAmount = Long.MAX_VALUE).extended(1, 0, emptyList()) }
    }
}
