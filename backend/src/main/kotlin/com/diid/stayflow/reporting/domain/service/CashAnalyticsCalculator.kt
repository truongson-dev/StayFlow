package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.CashAnalytics
import com.diid.stayflow.reporting.domain.model.CashBucket
import com.diid.stayflow.reporting.domain.model.CashHourFact
import com.diid.stayflow.reporting.domain.model.CashUnit
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.Notice
import com.diid.stayflow.reporting.domain.model.NoticeTone
import com.diid.stayflow.reporting.domain.model.Share
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.ZonedDateTime
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/**
 * Money in and out of the cash book by the time each line was entered (a line voided inside the period and its reversal
 * cancel out, a reversal of an earlier line is money out on its time). In is every `IN` line, out every `OUT` line, so a
 * refund is money out. An unpaid balance is not money in or out yet: it only appears in the notices, from the open debts.
 */
object CashAnalyticsCalculator {
    /** Fewer cash book lines than this in a period say too little to comment on ([enough]). */
    const val MIN_ENTRIES = 20L
    const val OTHER = "OTHER"
    private const val IN = "IN"
    private const val OUT = "OUT"
    private const val RECEIVABLE = "AR"
    private const val PAYABLE = "AP"
    private const val MIN_CHANGE_PERCENT = 10
    private const val DUE_SOON_DAYS = 6L
    private const val MAX_NOTICES = 3

    /** A period of up to two days is drawn by the hour, one of up to this many hotel dates by the day, a longer one by the week. */
    private val HOURLY_LIMIT: Duration = Duration.ofHours(48)
    private const val DAILY_LIMIT_DATES = 31L
    private val EXPENSE_GROUPS = mapOf("SUPPLIER" to "SUPPLIER", "SALARY" to "SALARY", "UTILITY" to "UTILITY")
    private val EXPENSE_ORDER = listOf("SUPPLIER", "SALARY", "UTILITY", OTHER)

    /** Payments for the stay: what guests pay for rooms, services and deposits, by the way they paid. */
    private val GUEST_PAYMENT_GROUPS = setOf("ROOM_PAYMENT", "SERVICE", "DEPOSIT")
    private val METHOD_ORDER = listOf("CASH", "BANK_TRANSFER", "CARD", "EWALLET", "OTA_COLLECT")

    /** A period with fewer cash book lines than [MIN_ENTRIES] says too little to comment on. */
    fun enough(hours: List<CashHourFact>) = hours.sumOf { it.entries } >= MIN_ENTRIES

    /** The figures are always computed; only the notices wait for [MIN_ENTRIES] lines, so a handful never makes a "trend". */
    fun analytics(
        period: AnalyticsPeriod,
        hours: List<CashHourFact>,
        previousHours: List<CashHourFact>,
        debts: List<DebtFact>,
        today: LocalDate,
    ): CashAnalytics {
        val enough = enough(hours)
        val unit = unit(period)
        return CashAnalytics(
            period,
            enough,
            if (enough) notices(hours, previousHours, debts, today) else emptyList(),
            hours.filter { it.direction == IN }.sumOf { it.amount },
            hours.filter { it.direction == OUT }.sumOf { it.amount },
            unit,
            buckets(period, unit, hours),
            AnalyticsShares.of(expenseByKind(hours).let { totals -> EXPENSE_ORDER.map { Triple(it, totals[it] ?: 0L, null) } }),
            AnalyticsShares.of(
                hours
                    .filter { it.direction == IN && it.group in GUEST_PAYMENT_GROUPS }
                    .groupBy { it.method }
                    .let { byMethod -> METHOD_ORDER.map { Triple(it, byMethod[it].orEmpty().sumOf { line -> line.amount }, null) } },
            ),
        )
    }

    internal fun unit(period: AnalyticsPeriod): CashUnit =
        when {
            period.current.length <= HOURLY_LIMIT -> CashUnit.HOUR
            period.dates.size <= DAILY_LIMIT_DATES -> CashUnit.DAY
            else -> CashUnit.WEEK
        }

    /**
     * The bars of the chart, one per [unit] the period touches, each with what came in and went out in it. Hours are whole
     * hours of the hotel's clock, days its dates and weeks Monday to Sunday; the first and the last day or week are cut to
     * the period, an hour is not (its lines are counted by the hour they were entered in).
     */
    internal fun buckets(
        period: AnalyticsPeriod,
        unit: CashUnit,
        hours: List<CashHourFact>,
    ): List<CashBucket> {
        val span = period.current
        val first =
            when (unit) {
                CashUnit.HOUR -> span.from.atZone(period.zone).truncatedTo(ChronoUnit.HOURS)
                CashUnit.DAY -> period.firstDate.atStartOfDay(period.zone)
                CashUnit.WEEK -> period.firstDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(period.zone)
            }

        fun next(at: ZonedDateTime) =
            when (unit) {
                CashUnit.HOUR -> at.plusHours(1)
                CashUnit.DAY -> at.plusDays(1)
                CashUnit.WEEK -> at.plusWeeks(1)
            }
        return generateSequence(first) { next(it) }
            .takeWhile { it.toInstant() < span.until }
            .map { start ->
                val end = next(start).toInstant()
                val inBucket = hours.filter { !it.hour.isBefore(start.toInstant()) && it.hour.isBefore(end) }
                CashBucket(
                    if (unit == CashUnit.HOUR) start.toInstant() else maxOf(start.toInstant(), span.from),
                    if (unit == CashUnit.HOUR) end else minOf(end, span.until),
                    inBucket.filter { it.direction == IN }.sumOf { it.amount },
                    inBucket.filter { it.direction == OUT }.sumOf { it.amount },
                )
            }.toList()
    }

    /** What money out was for: suppliers, wages, utilities; everything else (refunds, reversals, other costs) is [OTHER]. */
    private fun expenseByKind(hours: List<CashHourFact>): Map<String, Long> =
        hours.filter { it.direction == OUT }.groupBy { EXPENSE_GROUPS[it.group] ?: OTHER }.mapValues { entry ->
            entry.value.sumOf { it.amount }
        }

    /** At most three, in this order: money out against the period before, money still owed to the hotel, bills due within a week. */
    private fun notices(
        hours: List<CashHourFact>,
        previousHours: List<CashHourFact>,
        debts: List<DebtFact>,
        today: LocalDate,
    ): List<Notice> =
        listOfNotNull(
            expenseChange(hours, previousHours),
            debts.filter { it.kind == RECEIVABLE }.sumOf { it.remaining }.takeIf { it > 0 }?.let {
                Notice("CASH_RECEIVABLE_OPEN", NoticeTone.CAUTION, mapOf("amount" to it))
            },
            debts
                .filter { it.kind == PAYABLE && it.dueDate?.isAfter(today.plusDays(DUE_SOON_DAYS)) == false }
                .sumOf { it.remaining }
                .takeIf { it > 0 }
                ?.let { Notice("CASH_PAYABLE_DUE_SOON", NoticeTone.INFO, mapOf("amount" to it)) },
        ).take(MAX_NOTICES)

    /** Money out up or down by at least 10% against the period before; an increase names the cost that caused most of it. */
    private fun expenseChange(
        hours: List<CashHourFact>,
        previousHours: List<CashHourFact>,
    ): Notice? {
        val now = hours.filter { it.direction == OUT }.sumOf { it.amount }
        val before = previousHours.filter { it.direction == OUT }.sumOf { it.amount }
        if (before <= 0) return null
        val change = Math.round((now - before) * 100.0 / before).toInt()
        if (kotlin.math.abs(change) < MIN_CHANGE_PERCENT) return null
        val params = mutableMapOf<String, Any>("percent" to kotlin.math.abs(change))
        if (change > 0) mainCause(hours, previousHours)?.let { params["cause"] = it }
        return Notice(if (change > 0) "CASH_OUT_UP" else "CASH_OUT_DOWN", if (change > 0) NoticeTone.ALERT else NoticeTone.INFO, params)
    }

    /** The cost whose increase is at least half of the whole increase, else none. */
    private fun mainCause(
        hours: List<CashHourFact>,
        previousHours: List<CashHourFact>,
    ): String? {
        val now = expenseByKind(hours)
        val before = expenseByKind(previousHours)
        val rises = EXPENSE_ORDER.associateWith { (now[it] ?: 0) - (before[it] ?: 0) }.filter { it.value > 0 }
        val total = rises.values.sum()
        val top = rises.maxByOrNull { it.value } ?: return null
        return top.key.takeIf { top.value * 2 >= total }
    }
}
