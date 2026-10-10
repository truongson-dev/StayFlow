package com.diid.stayflow.reporting.adapter.inbound.web.response

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

data class ReportingErrorResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)

data class ReportCatalogEntryResponse(
    val key: String,
    val title: String,
    val group: String,
)

data class ReportColumnResponse(
    val key: String,
    val label: String,
    val kind: String,
)

data class ReportResponse(
    val key: String,
    val title: String,
    val from: LocalDate,
    val to: LocalDate,
    val columns: List<ReportColumnResponse>,
    val rows: List<Map<String, Any?>>,
    val totals: Map<String, Any?>,
)

/** [revenue] is the overnight room revenue of the [sold] rooms; day-use stays are apart (B75). */
data class KpiDayResponse(
    val date: LocalDate,
    val sold: Long,
    val available: Long?,
    val revenue: Long,
    val occupancy: BigDecimal?,
    val adr: Long,
    val revpar: Long?,
    val dayUse: Long,
    val dayUseRevenue: Long,
)

data class KpiResponse(
    val from: LocalDate,
    val to: LocalDate,
    val sold: Long,
    val available: Long?,
    val revenue: Long,
    val occupancy: BigDecimal?,
    val adr: Long,
    val revpar: Long?,
    val days: List<KpiDayResponse>,
    val dayUse: Long,
    val dayUseRevenue: Long,
)

data class RoomCountsResponse(
    val total: Long,
    val byStatus: Map<String, Long>,
    val byBusinessState: Map<String, Long>,
)

data class DashboardExceptionResponse(
    val key: String,
    val count: Long,
)

data class DashboardAttentionItemResponse(
    val key: String,
    val count: Long,
)

data class DashboardAttentionResponse(
    val items: List<DashboardAttentionItemResponse>,
)

data class DailyRevenueResponse(
    val date: LocalDate,
    val revenue: Long,
)

data class SourceBookingsResponse(
    val source: String,
    val bookings: Long,
    val revenue: Long,
)

data class DashboardResponse(
    val date: LocalDate,
    val kpi: KpiResponse,
    val rooms: RoomCountsResponse,
    val exceptions: List<DashboardExceptionResponse>,
    val revenue: List<DailyRevenueResponse>,
    val sources: List<SourceBookingsResponse>,
    val attention: DashboardAttentionResponse,
)

data class NightAuditItemResponse(
    val kind: String,
    val roomId: String?,
    val roomCode: String?,
    val bookingId: String?,
    val bookingCode: String?,
    val referenceId: String?,
    val since: Instant?,
    val reservationId: String? = null,
    val reservationCode: String? = null,
)

data class NightAuditFiguresResponse(
    val sold: Long,
    val available: Long?,
    val occupancy: BigDecimal?,
    val adr: Long,
    val revpar: Long?,
    val bookings: Long,
    val room: Long,
    val service: Long,
    val surcharge: Long,
    val discount: Long,
    val adjustment: Long,
    val fees: Long,
    val revenue: Long,
    val vat: Long,
    val dayUse: Long,
    val overnightRevenue: Long,
    val dayUseRevenue: Long,
)

data class NightAuditResponse(
    val date: LocalDate,
    val generatedAt: Instant,
    val asOf: Instant,
    val summary: Map<String, Long>,
    val total: Long,
    val items: List<NightAuditItemResponse>,
    val figures: NightAuditFiguresResponse,
    val stayHistoryComplete: Boolean = true,
    val stayHistoryKnownFrom: Instant? = null,
) {
    val truncated: Boolean get() = total > items.size
}

/** The first and the last included minute of the span and of the one of the same length before it. */
data class AnalyticsPeriodResponse(
    val from: Instant,
    val to: Instant,
    val previousFrom: Instant,
    val previousTo: Instant,
)

data class ShareResponse(
    val key: String,
    val count: Long,
    val percent: Int,
    val label: String?,
)

data class NoticeResponse(
    val code: String,
    val tone: String,
    val params: Map<String, Any>,
)

data class GuestAnalyticsResponse(
    val period: AnalyticsPeriodResponse,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<NoticeResponse>,
    val nationalities: List<ShareResponse>,
    val ageBands: List<ShareResponse>,
    val genders: List<ShareResponse>,
    val sources: List<ShareResponse>,
)

/** One bar of the cash chart: what came in and went out in `[from, until)`. */
data class CashBucketResponse(
    val from: Instant,
    val until: Instant,
    val income: Long,
    val expense: Long,
)

data class CashAnalyticsResponse(
    val period: AnalyticsPeriodResponse,
    val enough: Boolean,
    val notices: List<NoticeResponse>,
    val income: Long,
    val expense: Long,
    val unit: String,
    val buckets: List<CashBucketResponse>,
    val expenses: List<ShareResponse>,
    val methods: List<ShareResponse>,
)

data class HeatmapMonthResponse(
    val month: String,
    val cells: List<Int?>,
)

data class DemandAnalyticsResponse(
    val period: AnalyticsPeriodResponse,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<NoticeResponse>,
    val heatmap: List<HeatmapMonthResponse>,
    val leadTimes: List<ShareResponse>,
    val roomTypes: List<ShareResponse>,
)
