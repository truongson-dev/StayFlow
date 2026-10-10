package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.result.AnalyticsPeriodResult
import com.diid.stayflow.reporting.application.result.CashAnalyticsResult
import com.diid.stayflow.reporting.application.result.CashBucketResult
import com.diid.stayflow.reporting.application.result.DailyRevenueResult
import com.diid.stayflow.reporting.application.result.DashboardAttentionItemResult
import com.diid.stayflow.reporting.application.result.DashboardAttentionResult
import com.diid.stayflow.reporting.application.result.DashboardExceptionResult
import com.diid.stayflow.reporting.application.result.DashboardResult
import com.diid.stayflow.reporting.application.result.DemandAnalyticsResult
import com.diid.stayflow.reporting.application.result.GuestAnalyticsResult
import com.diid.stayflow.reporting.application.result.HeatmapMonthResult
import com.diid.stayflow.reporting.application.result.KpiDayResult
import com.diid.stayflow.reporting.application.result.KpiResult
import com.diid.stayflow.reporting.application.result.NightAuditFiguresResult
import com.diid.stayflow.reporting.application.result.NightAuditItemResult
import com.diid.stayflow.reporting.application.result.NightAuditResult
import com.diid.stayflow.reporting.application.result.NoticeResult
import com.diid.stayflow.reporting.application.result.ReportCatalogEntryResult
import com.diid.stayflow.reporting.application.result.ReportColumnResult
import com.diid.stayflow.reporting.application.result.ReportResult
import com.diid.stayflow.reporting.application.result.RoomCountsResult
import com.diid.stayflow.reporting.application.result.ShareResult
import com.diid.stayflow.reporting.application.result.SourceBookingsResult
import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.CashAnalytics
import com.diid.stayflow.reporting.domain.model.Dashboard
import com.diid.stayflow.reporting.domain.model.DemandAnalytics
import com.diid.stayflow.reporting.domain.model.GuestAnalytics
import com.diid.stayflow.reporting.domain.model.NightAudit
import com.diid.stayflow.reporting.domain.model.Notice
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.Share

internal fun ReportDefinition.result() = ReportCatalogEntryResult(key, title, group)

internal fun Report.result() =
    ReportResult(
        definition.key,
        definition.title,
        range.from,
        range.to,
        columns.map { ReportColumnResult(it.key, it.label, it.kind.name.lowercase()) },
        rows,
        totals,
    )

internal fun Dashboard.result() =
    DashboardResult(
        date,
        KpiResult(
            kpi.from,
            kpi.to,
            kpi.sold,
            kpi.available,
            kpi.revenue,
            kpi.occupancy,
            kpi.adr,
            kpi.revpar,
            kpi.days.map {
                KpiDayResult(it.date, it.sold, it.available, it.revenue, it.occupancy, it.adr, it.revpar, it.dayUse, it.dayUseRevenue)
            },
            kpi.dayUse,
            kpi.dayUseRevenue,
        ),
        RoomCountsResult(rooms.total, rooms.byStatus, rooms.byBusinessState),
        exceptions.map { DashboardExceptionResult(it.key.name, it.count) },
        revenue.map { DailyRevenueResult(it.date, it.revenue) },
        sources.map { SourceBookingsResult(it.source, it.bookings, it.revenue) },
        DashboardAttentionResult(attention.items.map { DashboardAttentionItemResult(it.key.name, it.count) }),
    )

internal fun NightAudit.result() =
    NightAuditResult(
        date,
        generatedAt,
        asOf,
        summary.mapKeys { it.key.name },
        summary.values.sum(),
        items.map {
            NightAuditItemResult(
                it.kind.name,
                it.roomId,
                it.roomCode,
                it.bookingId,
                it.bookingCode,
                it.referenceId,
                it.since,
                it.reservationId,
                it.reservationCode,
            )
        },
        figures.let {
            NightAuditFiguresResult(
                it.sold,
                it.available,
                it.occupancy,
                it.adr,
                it.revpar,
                it.bookings,
                it.room,
                it.service,
                it.surcharge,
                it.discount,
                it.adjustment,
                it.fees,
                it.revenue,
                it.vat,
                it.dayUse,
                it.overnightRevenue,
                it.dayUseRevenue,
            )
        },
        stayHistoryComplete,
        stayHistoryKnownFrom,
    )

private fun AnalyticsPeriod.result() = AnalyticsPeriodResult(current.from, to, previous.from, previousTo)

private fun Share.result() = ShareResult(key, count, percent, label)

private fun Notice.result() = NoticeResult(code, tone.name, params)

internal fun GuestAnalytics.result() =
    GuestAnalyticsResult(
        period.result(),
        bookings,
        enough,
        notices.map { it.result() },
        nationalities.map { it.result() },
        ageBands.map { it.result() },
        genders.map { it.result() },
        sources.map { it.result() },
    )

internal fun CashAnalytics.result() =
    CashAnalyticsResult(
        period.result(),
        enough,
        notices.map { it.result() },
        income,
        expense,
        unit.name,
        buckets.map { CashBucketResult(it.from, it.until, it.income, it.expense) },
        expenses.map { it.result() },
        methods.map { it.result() },
    )

internal fun DemandAnalytics.result() =
    DemandAnalyticsResult(
        period.result(),
        bookings,
        enough,
        notices.map { it.result() },
        heatmap.map { HeatmapMonthResult(it.month, it.cells) },
        leadTimes.map { it.result() },
        roomTypes.map { it.result() },
    )
