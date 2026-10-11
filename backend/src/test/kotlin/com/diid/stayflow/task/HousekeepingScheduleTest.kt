package com.diid.stayflow.task

import com.diid.stayflow.task.domain.service.HousekeepingSchedule
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

class HousekeepingScheduleTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val arrival = Instant.parse("2026-10-10T16:00:00Z")
    private val departure = Instant.parse("2026-10-14T05:00:00Z")
    private val schedule = HousekeepingSchedule(true, 1, LocalTime.of(10, 0))

    private fun due(
        now: String,
        checkout: Boolean = false,
    ) = schedule.dueDate(arrival, departure, checkout, zone, Instant.parse(now))

    @Test fun `arrival day and departure day do not create stayover visits`() {
        assertNull(due("2026-10-10T16:30:00Z"))
        assertNull(due("2026-10-14T03:00:00Z"))
        assertNull(due("2026-10-15T03:00:00Z"))
        assertEquals(LocalDate.parse("2026-10-11"), due("2026-10-11T03:00:00Z"))
        assertNull(due("2026-10-11T02:59:59Z"))
    }

    @Test fun `checkout suppresses work without claiming it was completed`() {
        assertNull(due("2026-10-11T04:00:00Z", checkout = true))
        assertEquals(LocalDate.parse("2026-10-11"), due("2026-10-11T04:00:00Z"))
    }

    @Test fun `interval is anchored to actual arrival and no backlog dates are invented`() {
        val alternate = schedule.copy(intervalDays = 2)
        assertNull(alternate.dueDate(arrival, departure, false, zone, Instant.parse("2026-10-11T06:00:00Z")))
        assertEquals(
            LocalDate.parse("2026-10-12"),
            alternate.dueDate(arrival, departure, false, zone, Instant.parse("2026-10-12T06:00:00Z")),
        )
        assertNull(schedule.copy(enabled = false).dueDate(arrival, departure, false, zone, Instant.parse("2026-10-12T06:00:00Z")))
    }

    @Test fun `spring daylight saving still schedules the next local day before 24 hours elapsed`() {
        assertEquals(
            LocalDate.parse("2026-03-08"),
            schedule.dueDate(
                Instant.parse("2026-03-08T04:00:00Z"),
                Instant.parse("2026-03-10T16:00:00Z"),
                false,
                ZoneId.of("America/New_York"),
                Instant.parse("2026-03-08T14:00:00Z"),
            ),
        )
    }
}
