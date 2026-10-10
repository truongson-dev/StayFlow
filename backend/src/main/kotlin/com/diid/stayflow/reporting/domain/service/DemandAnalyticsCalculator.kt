package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.DemandAnalytics
import com.diid.stayflow.reporting.domain.model.HeatmapMonth
import com.diid.stayflow.reporting.domain.model.Notice
import com.diid.stayflow.reporting.domain.model.NoticeTone
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.Share
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import java.math.RoundingMode
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/**
 * How busy the hotel is and how guests book. Occupancy is the reports' own figure (rooms sold ÷ rooms on sale, see
 * [ReportFormulas]); the arrivals counted are [AnalyticsStays]'s. Nothing here defines a second occupancy.
 */
object DemandAnalyticsCalculator {
    const val OTHER = "OTHER"
    private const val TOP_ROOM_TYPES = 5
    private const val MIN_LEAD_STAYS = 10
    private const val MIN_WEEKDAY_DATES = 4
    private const val MIN_WEEKEND_GAP_PERCENT = 10
    private const val MAX_NOTICES = 3
    private val WEEKEND = setOf(DayOfWeek.FRIDAY, DayOfWeek.SATURDAY)
    private val LEAD_BUCKETS = listOf("SAME_DAY", "DAYS_1_3", "DAYS_4_7", "DAYS_8_30", "OVER_30")

    fun analytics(
        accommodation: ReportingAccommodation,
        period: AnalyticsPeriod,
        arrivals: List<StayArrivalFact>,
        occupancy: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
        roomTypeNights: List<RoomTypeNightsFact>,
        roomTypes: List<RoomTypeFact>,
    ): DemandAnalytics {
        val decided = AnalyticsStays.decided(arrivals)
        val enough = AnalyticsStays.enough(arrivals)
        val leads = AnalyticsStays.stayed(arrivals).map { leadDays(accommodation, it) }
        val rooms = roomTypeShares(roomTypeNights, roomTypes)
        return DemandAnalytics(
            period,
            decided.size.toLong(),
            enough,
            // Only the notices wait for enough bookings; the figures are always there.
            if (enough) {
                notices(period, occupancy, available, leads, decided.size, AnalyticsStays.notUsed(arrivals).size, rooms)
            } else {
                emptyList()
            },
            heatmap(period, occupancy, available),
            leadShares(leads),
            rooms,
        )
    }

    /** Whole days between the day the booking was made and its check-in day, both in the hotel's time zone; a desk stay is 0. */
    internal fun leadDays(
        accommodation: ReportingAccommodation,
        arrival: StayArrivalFact,
    ): Long =
        if (arrival.desk) {
            0
        } else {
            maxOf(0, ChronoUnit.DAYS.between(accommodation.dateOf(arrival.createdAt), accommodation.dateOf(arrival.checkInAt)))
        }

    internal fun leadShares(leads: List<Long>): List<Share> {
        val buckets = leads.groupingBy { bucket(it) }.eachCount()
        return AnalyticsShares.of(LEAD_BUCKETS.map { Triple(it, (buckets[it] ?: 0).toLong(), null) }, keepEmpty = true)
    }

    private fun bucket(days: Long) =
        when {
            days == 0L -> LEAD_BUCKETS[0]
            days <= 3 -> LEAD_BUCKETS[1]
            days <= 7 -> LEAD_BUCKETS[2]
            days <= 30 -> LEAD_BUCKETS[3]
            else -> LEAD_BUCKETS[4]
        }

    private fun roomTypeShares(
        nights: List<RoomTypeNightsFact>,
        roomTypes: List<RoomTypeFact>,
    ): List<Share> {
        val names = roomTypes.associate { it.id to it.name }
        return AnalyticsShares
            .top(nights.groupBy { it.roomTypeId }.mapValues { entry -> entry.value.sumOf { it.nights } }, TOP_ROOM_TYPES, OTHER)
            .map { share -> share.copy(label = names[share.key]) }
    }

    /**
     * Occupancy of every month the period touches, by weekday: the nights sold on those dates over the rooms on sale on
     * them. A weekday with no date in the month, or no room on sale, is null.
     */
    internal fun heatmap(
        period: AnalyticsPeriod,
        occupancy: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
    ): List<HeatmapMonth> {
        val sold = occupancy.associate { it.date to it.sold }
        return period.dates
            .groupBy { YearMonth.from(it) }
            .map { (month, dates) ->
                HeatmapMonth(
                    month.toString(),
                    DayOfWeek.entries.map { weekday -> percent(dates.filter { it.dayOfWeek == weekday }, sold, available) },
                )
            }.filter { month -> month.cells.any { it != null } }
    }

    private fun percent(
        dates: List<LocalDate>,
        sold: Map<LocalDate, Long>,
        available: Map<LocalDate, Long?>,
    ): Int? {
        val onSale = dates.filter { (available[it] ?: 0) > 0 }
        val rooms = onSale.sumOf { available[it] ?: 0 }
        if (rooms == 0L) return null
        return ReportFormulas.occupancy(onSale.sumOf { sold[it] ?: 0 }, rooms).setScale(0, RoundingMode.HALF_UP).toInt()
    }

    /** At most three, in this order: Friday and Saturday against the rest, how far ahead guests book, cancellations, best room type. */
    private fun notices(
        period: AnalyticsPeriod,
        occupancy: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
        leads: List<Long>,
        decided: Int,
        unused: Int,
        rooms: List<Share>,
    ): List<Notice> =
        listOfNotNull(
            weekend(period, occupancy, available),
            lead(leads),
            if (unused > 0) Notice("DEMAND_CANCELLED", NoticeTone.CAUTION, mapOf("percent" to percentOf(unused, decided))) else null,
            rooms.filter { it.key != OTHER }.takeIf { it.size >= 2 }?.maxByOrNull { it.count }?.let {
                Notice(
                    "DEMAND_TOP_ROOM_TYPE",
                    NoticeTone.INFO,
                    mapOf(
                        "roomTypeId" to it.key,
                        "percent" to it.percent,
                        "name" to (it.label ?: ""),
                    ),
                )
            },
        ).take(MAX_NOTICES)

    private fun weekend(
        period: AnalyticsPeriod,
        occupancy: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
    ): Notice? {
        val sold = occupancy.associate { it.date to it.sold }
        val onSale = period.dates.filter { (available[it] ?: 0) > 0 }
        val (weekend, weekdays) = onSale.partition { it.dayOfWeek in WEEKEND }
        if (weekend.size < MIN_WEEKDAY_DATES || weekdays.size < MIN_WEEKDAY_DATES) return null
        val weekendRate = weekend.sumOf { sold[it] ?: 0 }.toDouble() / weekend.sumOf { available[it] ?: 0 }
        val weekdayRate = weekdays.sumOf { sold[it] ?: 0 }.toDouble() / weekdays.sumOf { available[it] ?: 0 }
        if (weekdayRate <= 0) return null
        val gap = ((weekendRate / weekdayRate - 1) * 100).let { Math.round(it).toInt() }
        if (kotlin.math.abs(gap) < MIN_WEEKEND_GAP_PERCENT) return null
        return Notice(
            if (gap > 0) "DEMAND_WEEKEND_BUSIER" else "DEMAND_WEEKEND_QUIETER",
            NoticeTone.INFO,
            mapOf("percent" to kotlin.math.abs(gap)),
        )
    }

    private fun lead(leads: List<Long>): Notice? {
        if (leads.size < MIN_LEAD_STAYS) return null
        val average = Math.round(leads.average()).toInt()
        return if (average == 0) {
            Notice("DEMAND_LEAD_SAME_DAY", NoticeTone.INFO)
        } else {
            Notice("DEMAND_LEAD_TIME", NoticeTone.INFO, mapOf("days" to average))
        }
    }

    private fun percentOf(
        part: Int,
        whole: Int,
    ): Int = Math.round(part * 100.0 / whole).toInt()
}
