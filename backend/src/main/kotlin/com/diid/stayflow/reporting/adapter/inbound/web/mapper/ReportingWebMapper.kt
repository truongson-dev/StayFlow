package com.diid.stayflow.reporting.adapter.inbound.web.mapper

import com.diid.stayflow.reporting.adapter.inbound.web.response.AnalyticsPeriodResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.CashAnalyticsResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.CashBucketResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DailyRevenueResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DashboardAttentionItemResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DashboardAttentionResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DashboardExceptionResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DashboardResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.DemandAnalyticsResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.GuestAnalyticsResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.HeatmapMonthResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.KpiDayResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.KpiResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.NightAuditFiguresResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.NightAuditItemResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.NightAuditResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.NoticeResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.ReportCatalogEntryResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.ReportColumnResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.ReportResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.RoomCountsResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.ShareResponse
import com.diid.stayflow.reporting.adapter.inbound.web.response.SourceBookingsResponse
import com.diid.stayflow.reporting.application.result.AnalyticsPeriodResult
import com.diid.stayflow.reporting.application.result.CashAnalyticsResult
import com.diid.stayflow.reporting.application.result.DashboardResult
import com.diid.stayflow.reporting.application.result.DemandAnalyticsResult
import com.diid.stayflow.reporting.application.result.GuestAnalyticsResult
import com.diid.stayflow.reporting.application.result.NightAuditResult
import com.diid.stayflow.reporting.application.result.NoticeResult
import com.diid.stayflow.reporting.application.result.ReportCatalogEntryResult
import com.diid.stayflow.reporting.application.result.ReportResult
import com.diid.stayflow.reporting.application.result.ShareResult

internal fun ReportCatalogEntryResult.response() = ReportCatalogEntryResponse(key, title, group)

internal fun ReportResult.response() =
    ReportResponse(key, title, from, to, columns.map { ReportColumnResponse(it.key, it.label, it.kind) }, rows, totals)

internal fun DashboardResult.response() =
    DashboardResponse(
        date,
        KpiResponse(
            kpi.from,
            kpi.to,
            kpi.sold,
            kpi.available,
            kpi.revenue,
            kpi.occupancy,
            kpi.adr,
            kpi.revpar,
            kpi.days.map {
                KpiDayResponse(it.date, it.sold, it.available, it.revenue, it.occupancy, it.adr, it.revpar, it.dayUse, it.dayUseRevenue)
            },
            kpi.dayUse,
            kpi.dayUseRevenue,
        ),
        RoomCountsResponse(rooms.total, rooms.byStatus, rooms.byBusinessState),
        exceptions.map { DashboardExceptionResponse(it.key, it.count) },
        revenue.map { DailyRevenueResponse(it.date, it.revenue) },
        sources.map { SourceBookingsResponse(it.source, it.bookings, it.revenue) },
        DashboardAttentionResponse(attention.items.map { DashboardAttentionItemResponse(it.key, it.count) }),
    )

internal fun NightAuditResult.response() =
    NightAuditResponse(
        date,
        generatedAt,
        asOf,
        summary,
        total,
        items.map {
            NightAuditItemResponse(
                it.kind,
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
            NightAuditFiguresResponse(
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

private fun AnalyticsPeriodResult.response() = AnalyticsPeriodResponse(from, to, previousFrom, previousTo)

private fun ShareResult.response() = ShareResponse(key, count, percent, label)

private fun NoticeResult.response() = NoticeResponse(code, tone, params)

internal fun GuestAnalyticsResult.response() =
    GuestAnalyticsResponse(
        period.response(),
        bookings,
        enough,
        notices.map { it.response() },
        nationalities.map { it.response() },
        ageBands.map { it.response() },
        genders.map { it.response() },
        sources.map { it.response() },
    )

internal fun CashAnalyticsResult.response() =
    CashAnalyticsResponse(
        period.response(),
        enough,
        notices.map { it.response() },
        income,
        expense,
        unit,
        buckets.map { CashBucketResponse(it.from, it.until, it.income, it.expense) },
        expenses.map { it.response() },
        methods.map { it.response() },
    )

internal fun DemandAnalyticsResult.response() =
    DemandAnalyticsResponse(
        period.response(),
        bookings,
        enough,
        notices.map { it.response() },
        heatmap.map { HeatmapMonthResponse(it.month, it.cells) },
        leadTimes.map { it.response() },
        roomTypes.map { it.response() },
    )
