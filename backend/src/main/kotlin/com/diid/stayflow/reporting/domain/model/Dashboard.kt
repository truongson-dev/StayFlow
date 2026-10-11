package com.diid.stayflow.reporting.domain.model

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

/**
 * One date of the occupancy report (B75): [sold] rooms and their overnight room [revenue] (the ADR basis), the
 * [dayUse] stays and their [dayUseRevenue]; the room revenue is the two added up.
 */
data class KpiDay(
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

/** Contract 08 §1 over `[from, to]`; the aggregate is recomputed from the summed counts, as [KpiDay] reads. */
data class Kpi(
    val from: LocalDate,
    val to: LocalDate,
    val sold: Long,
    val available: Long?,
    val revenue: Long,
    val occupancy: BigDecimal?,
    val adr: Long,
    val revpar: Long?,
    val days: List<KpiDay>,
    val dayUse: Long,
    val dayUseRevenue: Long,
)

/** Active rooms by physical status and by read-time business state (a room may hold several states). */
data class RoomCounts(
    val total: Long,
    val byStatus: Map<String, Long>,
    val byBusinessState: Map<String, Long>,
)

enum class DashboardExceptionKey {
    HOUSEKEEPING_OPEN,
    MAINTENANCE_OPEN,
    DEBTS_UNSETTLED,
    STOCK_LOW,
}

data class DashboardException(
    val key: DashboardExceptionKey,
    val count: Long,
)

enum class DashboardAttentionKey {
    ARRIVING,
    DEPARTING,
    OVERDUE,
    RESERVED,
    HOUSEKEEPING_OPEN,
    MAINTENANCE_OPEN,
    DEBTS_UNSETTLED,
    STOCK_LOW,
}

data class DashboardAttentionItem(
    val key: DashboardAttentionKey,
    val count: Long,
)

data class DashboardAttention(
    val items: List<DashboardAttentionItem>,
)

data class DailyRevenue(
    val date: LocalDate,
    val revenue: Long,
)

data class SourceBookings(
    val source: String,
    val bookings: Long,
    val revenue: Long,
)

data class Dashboard(
    val date: LocalDate,
    val kpi: Kpi,
    val rooms: RoomCounts,
    val exceptions: List<DashboardException>,
    val revenue: List<DailyRevenue>,
    val sources: List<SourceBookings>,
    val attention: DashboardAttention = DashboardAttention(emptyList()),
)

/** The six read-only checks of contract 08 §4. */
enum class NightAuditKind {
    OCCUPIED_NO_GUEST,
    AVAILABLE_WITH_GUEST,
    HOUSEKEEPING_OVER_24H,
    OVERDUE_CHECKOUT,
    CASH_SHIFT_NOT_CLOSED,
    EINVOICE_STUCK,
}

/** [referenceId] names the task, cash shift or e-invoice the item is about; [since] is when the anomaly started. */
data class NightAuditItem(
    val kind: NightAuditKind,
    val roomId: String? = null,
    val roomCode: String? = null,
    val bookingId: String? = null,
    val bookingCode: String? = null,
    val referenceId: String? = null,
    val since: Instant? = null,
    val reservationId: String? = null,
    val reservationCode: String? = null,
)

/**
 * B38 figures of the audited business date, the very cells of that date's row in the daily revenue and occupancy
 * reports: rooms [sold] overnight and [available] (out-of-order rooms left out), OCC/ADR/RevPAR, revenue before VAT
 * with the cancellation and no-show [fees] (B72), and the [dayUse] stays with the split of the room revenue into
 * [overnightRevenue] and [dayUseRevenue] (B75).
 */
data class NightAuditFigures(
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

/** [asOf] is the instant the checks describe: [generatedAt] for the current business date, the end of a closed one. */
data class NightAudit(
    val date: LocalDate,
    val generatedAt: Instant,
    val asOf: Instant,
    val summary: Map<NightAuditKind, Long>,
    val items: List<NightAuditItem>,
    val figures: NightAuditFigures,
    val stayHistoryComplete: Boolean = true,
    val stayHistoryKnownFrom: Instant? = null,
)
