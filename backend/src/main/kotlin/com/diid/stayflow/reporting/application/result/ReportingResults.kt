package com.diid.stayflow.reporting.application.result

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

data class ReportCatalogEntryResult(
    val key: String,
    val title: String,
    val group: String,
)

/** `kind` is `text`, `number`, `money` or `percent`. */
data class ReportColumnResult(
    val key: String,
    val label: String,
    val kind: String,
)

/** Row cells are strings, whole numbers (counts, VND) or one-decimal percentages; totals skip text columns. */
data class ReportResult(
    val key: String,
    val title: String,
    val from: LocalDate,
    val to: LocalDate,
    val columns: List<ReportColumnResult>,
    val rows: List<Map<String, Any?>>,
    val totals: Map<String, Any?>,
)

class ReportFileResult(
    val fileName: String,
    val content: ByteArray,
)

/** [revenue] is the overnight room revenue of the [sold] rooms; day-use stays are apart (B75). */
data class KpiDayResult(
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

data class KpiResult(
    val from: LocalDate,
    val to: LocalDate,
    val sold: Long,
    val available: Long?,
    val revenue: Long,
    val occupancy: BigDecimal?,
    val adr: Long,
    val revpar: Long?,
    val days: List<KpiDayResult>,
    val dayUse: Long,
    val dayUseRevenue: Long,
)

data class RoomCountsResult(
    val total: Long,
    val byStatus: Map<String, Long>,
    val byBusinessState: Map<String, Long>,
)

data class DashboardExceptionResult(
    val key: String,
    val count: Long,
)

data class DashboardAttentionItemResult(
    val key: String,
    val count: Long,
)

data class DashboardAttentionResult(
    val items: List<DashboardAttentionItemResult>,
)

data class DailyRevenueResult(
    val date: LocalDate,
    val revenue: Long,
)

data class SourceBookingsResult(
    val source: String,
    val bookings: Long,
    val revenue: Long,
)

data class DashboardResult(
    val date: LocalDate,
    val kpi: KpiResult,
    val rooms: RoomCountsResult,
    val exceptions: List<DashboardExceptionResult>,
    val revenue: List<DailyRevenueResult>,
    val sources: List<SourceBookingsResult>,
    val attention: DashboardAttentionResult = DashboardAttentionResult(emptyList()),
)

data class NightAuditItemResult(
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

/** The audited date's cells of the daily revenue and occupancy reports (B38); money before VAT. */
data class NightAuditFiguresResult(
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

/** [summary] counts items per kind, every kind listed. */
data class NightAuditResult(
    val date: LocalDate,
    val generatedAt: Instant,
    val asOf: Instant,
    val summary: Map<String, Long>,
    val total: Long,
    val items: List<NightAuditItemResult>,
    val figures: NightAuditFiguresResult,
    val stayHistoryComplete: Boolean = true,
    val stayHistoryKnownFrom: Instant? = null,
) {
    val truncated: Boolean get() = total > items.size
}

/** The first and the last included minute of the span and of the one of the same length before it. */
data class AnalyticsPeriodResult(
    val from: Instant,
    val to: Instant,
    val previousFrom: Instant,
    val previousTo: Instant,
)

data class ShareResult(
    val key: String,
    val count: Long,
    val percent: Int,
    val label: String?,
)

data class NoticeResult(
    val code: String,
    val tone: String,
    val params: Map<String, Any>,
)

data class GuestAnalyticsResult(
    val period: AnalyticsPeriodResult,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<NoticeResult>,
    val nationalities: List<ShareResult>,
    val ageBands: List<ShareResult>,
    val genders: List<ShareResult>,
    val sources: List<ShareResult>,
)

/** One bar of the cash chart: what came in and went out in `[from, until)`. */
data class CashBucketResult(
    val from: Instant,
    val until: Instant,
    val income: Long,
    val expense: Long,
)

data class CashAnalyticsResult(
    val period: AnalyticsPeriodResult,
    val enough: Boolean,
    val notices: List<NoticeResult>,
    val income: Long,
    val expense: Long,
    val unit: String,
    val buckets: List<CashBucketResult>,
    val expenses: List<ShareResult>,
    val methods: List<ShareResult>,
)

data class HeatmapMonthResult(
    val month: String,
    val cells: List<Int?>,
)

data class DemandAnalyticsResult(
    val period: AnalyticsPeriodResult,
    val bookings: Long,
    val enough: Boolean,
    val notices: List<NoticeResult>,
    val heatmap: List<HeatmapMonthResult>,
    val leadTimes: List<ShareResult>,
    val roomTypes: List<ShareResult>,
)
