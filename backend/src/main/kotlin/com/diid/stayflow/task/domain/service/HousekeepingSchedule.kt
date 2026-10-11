package com.diid.stayflow.task.domain.service

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/** Hotel-local calendar days, not elapsed 24-hour blocks. A departure always takes precedence over stayover work. */
data class HousekeepingSchedule(
    val enabled: Boolean,
    val intervalDays: Int,
    val serviceAt: LocalTime,
) {
    init {
        require(intervalDays in 1..30)
        require(serviceAt.second == 0 && serviceAt.nano == 0)
    }

    /** Only today's visit is generated; a restarted worker must not manufacture missed historical tasks. */
    fun dueDate(
        checkedInAt: Instant,
        expectedCheckoutAt: Instant,
        checkoutStarted: Boolean,
        zone: ZoneId,
        now: Instant,
    ): LocalDate? {
        if (!enabled || checkoutStarted) return null
        val localNow = now.atZone(zone)
        val today = localNow.toLocalDate()
        val arrived = checkedInAt.atZone(zone).toLocalDate()
        if (localNow.toLocalTime().isBefore(serviceAt) || !today.isAfter(arrived)) return null
        if (!today.isBefore(expectedCheckoutAt.atZone(zone).toLocalDate())) return null
        val days = ChronoUnit.DAYS.between(arrived, today)
        return today.takeIf { days % intervalDays == 0L }
    }
}
