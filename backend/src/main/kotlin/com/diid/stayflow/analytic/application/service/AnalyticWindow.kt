package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/** [days] is the number of hotel days the span covers. */
internal data class AnalyticWindow(
    val from: Instant,
    val until: Instant,
    val days: Int,
)

/** The longest span a viewer may pick by dates: every read folds the events of the whole span. */
internal const val MAX_WINDOW_DAYS = 90

/**
 * The span of a read: the last 1, 7 or 30 hotel days up to [now], or the whole hotel days from [from] to [to]. Dates
 * win over [days]; a range reaches no further than today, and its last day ends at midnight, or at [now] for today.
 */
internal fun analyticWindow(
    now: Instant,
    zone: ZoneId,
    days: Int?,
    from: LocalDate?,
    to: LocalDate?,
): AnalyticWindow {
    val today = now.atZone(zone).toLocalDate()
    if (from == null && to == null) {
        analyticRequire(days in setOf(1, 7, 30), AnalyticFailureKind.INVALID_INPUT, "Choose 1, 7 or 30 days")
        return AnalyticWindow(today.minusDays(days!! - 1L).atStartOfDay(zone).toInstant(), now, days)
    }
    if (from == null ||
        to == null
    ) {
        throw AnalyticFailure("ANALYTIC_INVALID_INPUT", AnalyticFailureKind.INVALID_INPUT, "Choose the first and the last day")
    }
    analyticRequire(
        !from.isAfter(to) && !from.isAfter(today),
        AnalyticFailureKind.INVALID_INPUT,
        "Choose days up to today, the first before the last",
    )
    val last = minOf(to, today)
    val length = ChronoUnit.DAYS.between(from, last).toInt() + 1
    analyticRequire(length <= MAX_WINDOW_DAYS, AnalyticFailureKind.INVALID_INPUT, "Choose at most $MAX_WINDOW_DAYS days")
    val until =
        if (last == today) {
            now
        } else {
            last
                .plusDays(1)
                .atStartOfDay(zone)
                .toInstant()
                .minusNanos(1)
        }
    return AnalyticWindow(from.atStartOfDay(zone).toInstant(), until, length)
}
