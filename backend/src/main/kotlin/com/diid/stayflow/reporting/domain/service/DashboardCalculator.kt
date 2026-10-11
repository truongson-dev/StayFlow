package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.DailyRevenue
import com.diid.stayflow.reporting.domain.model.Kpi
import com.diid.stayflow.reporting.domain.model.KpiDay
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomCounts
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.SourceBookings
import java.time.LocalDate

/** Dashboard figures of contract 08 §3, with the report formulas of §1 so both screens agree. */
object DashboardCalculator {
    const val KPI_DAYS = 7L
    const val SOURCE_DAYS = 30L

    fun kpi(
        range: ReportRange,
        days: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
    ): Kpi {
        val byDate = days.associateBy { it.date }
        val kpiDays =
            range.dates.map { date ->
                val fact = byDate[date] ?: OccupancyDayFact(date, 0, 0)
                val rooms = available[date]
                KpiDay(
                    date,
                    fact.sold,
                    rooms,
                    fact.revenue,
                    rooms?.let { ReportFormulas.occupancy(fact.sold, it) },
                    ReportFormulas.adr(fact.revenue, fact.sold),
                    rooms?.let { ReportFormulas.revpar(fact.revenue, it) },
                    fact.dayUse,
                    fact.dayUseRevenue,
                )
            }
        val sold = kpiDays.sumOf { it.sold }
        val totalAvailable = if (kpiDays.any { it.available == null }) null else kpiDays.sumOf { requireNotNull(it.available) }
        val revenue = kpiDays.sumOf { it.revenue }
        return Kpi(
            range.from,
            range.to,
            sold,
            totalAvailable,
            revenue,
            totalAvailable?.let { ReportFormulas.occupancy(sold, it) },
            ReportFormulas.adr(revenue, sold),
            totalAvailable?.let { ReportFormulas.revpar(revenue, it) },
            kpiDays,
            kpiDays.sumOf { it.dayUse },
            kpiDays.sumOf { it.dayUseRevenue },
        )
    }

    fun rooms(
        rooms: List<RoomFact>,
        bookings: List<RoomBookingFact>,
    ): RoomCounts {
        val active = rooms.filter { it.active }
        val activeIds = active.map { it.id }.toSet()
        val states =
            bookings
                .filter { it.roomId in activeIds }
                .flatMap { it.businessStates }
                .groupingBy { it }
                .eachCount()
                .mapValues { it.value.toLong() }
                .toSortedMap()
        return RoomCounts(
            active.size.toLong(),
            active
                .groupingBy { it.status }
                .eachCount()
                .mapValues { it.value.toLong() }
                .toSortedMap(),
            states,
        )
    }

    /** B38: the revenue of each business date of [range], as the daily revenue report shows it. */
    fun revenue(
        range: ReportRange,
        days: List<RevenueDay>,
    ): List<DailyRevenue> {
        val byDate = days.associateBy { it.date }
        return range.dates.map { date -> DailyRevenue(date, byDate[date]?.revenue ?: 0) }
    }

    /** B38: the by-source report's rows, on the same stay-night basis, fee-only bookings included (B72). */
    fun sources(revenues: List<AccountRevenue>): List<SourceBookings> =
        revenues
            .groupBy { it.account.source }
            .map { (source, group) ->
                SourceBookings(source, group.size.toLong(), group.sumOf { it.revenue })
            }.sortedWith(compareByDescending<SourceBookings> { it.revenue }.thenBy { it.source })
}
