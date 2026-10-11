package com.diid.stayflow.reporting.domain.model

import com.diid.stayflow.reporting.domain.exception.invalidField
import com.diid.stayflow.reporting.domain.exception.missing
import java.time.LocalDate
import java.time.temporal.ChronoUnit

enum class ReportColumnKind {
    TEXT,
    NUMBER,
    MONEY,
    PERCENT,
}

/** [codes] labels the backend codes a text column carries, for the workbook; rows and the JSON keep the codes. */
data class ReportColumn(
    val key: String,
    val label: String,
    val kind: ReportColumnKind,
    val codes: Map<String, String> = emptyMap(),
)

/** The twelve reports of contract 08 §2, in display order; [key] is the path segment. */
enum class ReportDefinition(
    val key: String,
    val title: String,
    val group: String,
) {
    REVENUE_DAILY("revenue-daily", "Doanh thu theo ngày", "Doanh thu"),
    REVENUE_MONTHLY("revenue-monthly", "Doanh thu theo tháng", "Doanh thu"),
    OCCUPANCY("occupancy", "Công suất phòng (OCC / ADR / RevPAR)", "Công suất"),
    BY_ROOM_TYPE("by-room-type", "Doanh thu theo hạng phòng", "Doanh thu"),
    BY_SOURCE("by-source", "Doanh thu theo nguồn", "Doanh thu"),
    SERVICES("services", "Dịch vụ / F&B", "Dịch vụ"),
    INVENTORY("inventory", "Kho: tồn, nhập, xuất", "Kho"),
    GUESTS("guests", "Khách lưu trú", "Khách"),
    DEBTS("debts", "Công nợ AR / AP", "Tài chính"),
    CASH_SHIFTS("cash-shifts", "Ca thu ngân", "Tài chính"),
    VOUCHERS("vouchers", "Voucher đã dùng", "Khuyến mãi"),
    TAX("tax", "VAT hóa đơn điện tử đã phát hành", "Tài chính"),
    ;

    companion object {
        fun of(key: String): ReportDefinition = entries.firstOrNull { it.key == key } ?: missing("Report not found")
    }
}

/** Business dates `[from, to]` of the accommodation time zone, at most [MAX_DAYS] days (contract 08 §1). */
data class ReportRange(
    val from: LocalDate,
    val to: LocalDate,
) {
    init {
        if (to.isBefore(from)) invalidField("to", "to must not be before from")
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) invalidField("to", "A report covers at most $MAX_DAYS days")
    }

    val dates: List<LocalDate> get() = (0..ChronoUnit.DAYS.between(from, to)).map { from.plusDays(it) }

    companion object {
        const val MAX_DAYS = 366L
        const val DEFAULT_DAYS = 30L

        /** A missing [to] is [today]; a missing [from] is [DEFAULT_DAYS] days ending at `to`. */
        fun of(
            from: LocalDate?,
            to: LocalDate?,
            today: LocalDate,
        ): ReportRange {
            val end = to ?: today
            return ReportRange(from ?: end.minusDays(DEFAULT_DAYS - 1), end)
        }
    }
}

/**
 * One report run: rows carry text, [Long] counts and money, or [java.math.BigDecimal] percentages by column key;
 * [totals] hold every non-text column (percent and averages recomputed from the summed columns).
 */
data class Report(
    val definition: ReportDefinition,
    val range: ReportRange,
    val columns: List<ReportColumn>,
    val rows: List<Map<String, Any?>>,
    val totals: Map<String, Any?>,
)
