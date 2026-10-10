package com.diid.stayflow.reporting.domain.model

import com.diid.stayflow.reporting.domain.exception.invalidField
import com.diid.stayflow.reporting.domain.exception.invalidRange
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/** A stretch of time `[from, until)`; both ends are whole minutes. */
data class AnalyticsSpan(
    val from: Instant,
    val until: Instant,
) {
    val length: Duration get() = Duration.between(from, until)

    /** The span of the same length right before this one. */
    fun before(): AnalyticsSpan = AnalyticsSpan(from.minus(length), from)
}

/**
 * The time the analytics look at, in the hotel's time zone, and the [previous] span of the same length right before it,
 * which the notices compare against. The owner picks the first and the last minute (`to` is included, so the span ends one
 * minute after it); a read never covers more than [MAX_DATES] hotel dates, whatever the age of the hotel, and the
 * comparison span is not longer than that.
 */
data class AnalyticsPeriod(
    val zone: ZoneId,
    val current: AnalyticsSpan,
    val previous: AnalyticsSpan,
) {
    /** The last minute of the span, the `to` the owner picked. */
    val to: Instant get() = current.until.minus(1, ChronoUnit.MINUTES)
    val previousTo: Instant get() = previous.until.minus(1, ChronoUnit.MINUTES)

    /** The hotel dates the span touches. */
    val firstDate: LocalDate get() = current.from.atZone(zone).toLocalDate()
    val lastDate: LocalDate get() = to.atZone(zone).toLocalDate()
    val dates: List<LocalDate> get() = (0..ChronoUnit.DAYS.between(firstDate, lastDate)).map { firstDate.plusDays(it) }

    /** The same period widened to whole hotel dates, for figures that exist per date only (the demand tab). */
    fun wholeDates(): AnalyticsPeriod =
        of(
            zone,
            AnalyticsSpan(firstDate.atStartOfDay(zone).toInstant(), lastDate.plusDays(1).atStartOfDay(zone).toInstant()),
        )

    companion object {
        const val MAX_DATES = 366L
        const val RANGE_ORDER = "REPORTING_ANALYTICS_RANGE_ORDER"
        const val RANGE_TOO_LONG = "REPORTING_ANALYTICS_RANGE_TOO_LONG"
        const val RANGE_FUTURE = "REPORTING_ANALYTICS_RANGE_FUTURE"

        private fun of(
            zone: ZoneId,
            current: AnalyticsSpan,
        ) = AnalyticsPeriod(zone, current, current.before())

        /**
         * [from] to [to], both included to their minute. [to] may be any time of the hotel's today (a range ending "today"
         * ends at its last minute), but not a later date.
         */
        fun of(
            from: Instant?,
            to: Instant?,
            accommodation: ReportingAccommodation,
            now: Instant,
        ): AnalyticsPeriod {
            if (from == null) invalidField("from", "from is required")
            if (to == null) invalidField("to", "to is required")
            val first = from.truncatedTo(ChronoUnit.MINUTES)
            val last = to.truncatedTo(ChronoUnit.MINUTES)
            if (!first.isBefore(last)) invalidRange(RANGE_ORDER, "from", "from must be before to")
            if (accommodation.dateOf(last).isAfter(accommodation.today(now))) {
                invalidRange(RANGE_FUTURE, "to", "to must not be after today")
            }
            if (ChronoUnit.DAYS.between(accommodation.dateOf(first), accommodation.dateOf(last)) >= MAX_DATES) {
                invalidRange(RANGE_TOO_LONG, "to", "A period covers at most $MAX_DATES days", mapOf("maxDays" to MAX_DATES))
            }
            return of(accommodation.zone, AnalyticsSpan(first, last.plus(1, ChronoUnit.MINUTES)))
        }
    }
}

/** A part of a whole: [percent] is a whole number and the parts of one chart add up to 100 ([AnalyticsShares]). */
data class Share(
    val key: String,
    val count: Long,
    val percent: Int,
    val label: String? = null,
)

enum class NoticeTone {
    INFO,
    CAUTION,
    ALERT,
}

/**
 * One plain sentence "worth noticing", named by [code] and filled by [params]; the client owns the words. A notice is
 * only produced when the numbers behind it support it.
 */
data class Notice(
    val code: String,
    val tone: NoticeTone,
    val params: Map<String, Any> = emptyMap(),
)

/** Below this many decided bookings (arrived, cancelled or no-show) a period says too little to chart. */
const val ANALYTICS_MIN_BOOKINGS = 20

data class GuestAnalytics(
    val period: AnalyticsPeriod,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<Notice>,
    val nationalities: List<Share>,
    val ageBands: List<Share>,
    val genders: List<Share>,
    val sources: List<Share>,
)

/** How long one bar of the cash chart is. */
enum class CashUnit {
    HOUR,
    DAY,
    WEEK,
}

/** What came in and went out in `[from, until)`, one bar of the cash chart; a day or week is cut to the period. */
data class CashBucket(
    val from: Instant,
    val until: Instant,
    val income: Long,
    val expense: Long,
)

data class CashAnalytics(
    val period: AnalyticsPeriod,
    val enough: Boolean,
    val notices: List<Notice>,
    val income: Long,
    val expense: Long,
    val unit: CashUnit,
    val buckets: List<CashBucket>,
    val expenses: List<Share>,
    val methods: List<Share>,
)

/** [cells] are the occupancy percent of Monday to Sunday in [month] (`yyyy-MM`); null where no room was on sale. */
data class HeatmapMonth(
    val month: String,
    val cells: List<Int?>,
)

data class DemandAnalytics(
    val period: AnalyticsPeriod,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<Notice>,
    val heatmap: List<HeatmapMonth>,
    val leadTimes: List<Share>,
    val roomTypes: List<Share>,
)
