package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.service.MAX_WINDOW_DAYS
import com.diid.stayflow.analytic.application.service.analyticWindow
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class AnalyticWindowTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")

    /** 2026-10-30 10:00 in the hotel. */
    private val now = Instant.parse("2026-10-30T03:00:00Z")
    private val today = LocalDate.parse("2026-10-30")

    private fun window(
        days: Int?,
        from: LocalDate? = null,
        to: LocalDate? = null,
    ) = analyticWindow(now, zone, days, from, to)

    @Test fun `recent days start at the hotel's midnight and run to now`() {
        val week = window(7)
        assertEquals(today.minusDays(6).atStartOfDay(zone).toInstant(), week.from)
        assertEquals(now, week.until)
        assertEquals(7, week.days)
    }

    @Test fun `dates win over days and a past range ends just before the next midnight`() {
        val range = window(7, LocalDate.parse("2026-10-10"), LocalDate.parse("2026-10-12"))
        assertEquals(LocalDate.parse("2026-10-10").atStartOfDay(zone).toInstant(), range.from)
        assertEquals(
            LocalDate
                .parse("2026-10-13")
                .atStartOfDay(zone)
                .toInstant()
                .minusNanos(1),
            range.until,
        )
        assertEquals(3, range.days)
    }

    @Test fun `a range reaching today ends now and a later last day is cut at today`() {
        val range = window(null, today.minusDays(1), today.plusDays(5))
        assertEquals(now, range.until)
        assertEquals(2, range.days)
    }

    @Test fun `one day is allowed`() {
        assertEquals(1, window(null, today, today).days)
    }

    @Test fun `rejects what no read can answer`() {
        listOf(
            { window(14) },
            { window(null) },
            { window(null, today, null) },
            { window(null, null, today) },
            { window(null, today, today.minusDays(1)) },
            { window(null, today.plusDays(1), today.plusDays(2)) },
            { window(null, today.minusDays(MAX_WINDOW_DAYS.toLong()), today) },
        ).forEach { read -> assertThrows(AnalyticFailure::class.java) { read() } }
        assertEquals(MAX_WINDOW_DAYS, window(null, today.minusDays(MAX_WINDOW_DAYS - 1L), today).days)
    }
}
