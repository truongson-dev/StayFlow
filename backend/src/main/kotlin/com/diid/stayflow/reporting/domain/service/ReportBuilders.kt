package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.CashShiftFact
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.IssuedInvoiceFact
import com.diid.stayflow.reporting.domain.model.NightAuditFigures
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportColumn
import com.diid.stayflow.reporting.domain.model.ReportColumnKind
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.ServiceSaleFact
import com.diid.stayflow.reporting.domain.model.StockFact
import com.diid.stayflow.reporting.domain.model.VoucherUsageFact
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** Pure report builders over reporting-owned facts; each keeps the columns of contract 08 §2. */
object ReportBuilders {
    private const val UNKNOWN = "—"
    private const val FEES = "Phí hủy/không đến (sau miễn)"

    /** B94: the debt aging bucket codes Finance reports, labelled for the workbook. */
    private val AGING_BUCKETS =
        mapOf(
            "current" to "Chưa đến hạn",
            "1-30" to "Quá hạn 1–30 ngày",
            "31-60" to "Quá hạn 31–60 ngày",
            "61-90" to "Quá hạn 61–90 ngày",
            "90+" to "Quá hạn trên 90 ngày",
        )

    /** B38: one row per business date, revenue recognized as [RevenueRecognition] does. */
    fun revenueDaily(
        range: ReportRange,
        days: List<RevenueDay>,
    ): Report {
        val byDate = days.associateBy { it.date }
        return revenue(ReportDefinition.REVENUE_DAILY, range, range.dates.map { it.toString() to listOfNotNull(byDate[it]) })
    }

    fun revenueMonthly(
        range: ReportRange,
        days: List<RevenueDay>,
    ): Report {
        val byMonth = days.groupBy { YearMonth.from(it.date) }
        val months = generateSequence(YearMonth.from(range.from)) { it.plusMonths(1) }.takeWhile { !it.isAfter(YearMonth.from(range.to)) }
        return revenue(ReportDefinition.REVENUE_MONTHLY, range, months.map { it.toString() to byMonth[it].orEmpty() }.toList())
    }

    private fun revenue(
        definition: ReportDefinition,
        range: ReportRange,
        periods: List<Pair<String, List<RevenueDay>>>,
    ): Report {
        val columns =
            listOf(
                text("period", "Kỳ"),
                number("bookings", "Số đặt phòng / lưu trú"),
                money("room", "Tiền phòng"),
                money("service", "Dịch vụ"),
                money("surcharge", "Phụ thu"),
                money("discount", "Giảm giá"),
                money("adjustment", "Điều chỉnh"),
                money("fees", FEES),
                money("revenue", "Doanh thu"),
                money("vat", "VAT trên doanh thu"),
            )
        val rows = periods.map { (period, days) -> mapOf("period" to period) + revenueRow(days) }
        // A booking staying across several dates is one booking of the range, not one per date.
        val totals =
            sums(columns, rows) + (
                "bookings" to
                    periods
                        .flatMap { it.second }
                        .flatMap { it.bookings }
                        .toSet()
                        .size
                        .toLong()
            )
        return Report(definition, range, columns, rows, totals)
    }

    /**
     * The revenue cells of the given dates; the night audit shows the same cells for its date. `revenue` is the sum of
     * the money columns before it: `room - discount + service + surcharge + adjustment + fees` (B72).
     */
    fun revenueRow(days: List<RevenueDay>): Map<String, Long> =
        mapOf(
            "bookings" to
                days
                    .flatMap { it.bookings }
                    .toSet()
                    .size
                    .toLong(),
            "room" to days.sumOf { it.room },
            "service" to days.sumOf { it.service },
            "surcharge" to days.sumOf { it.surcharge },
            "discount" to days.sumOf { it.discount },
            "adjustment" to days.sumOf { it.adjustment },
            "fees" to days.sumOf { it.fees },
            "revenue" to days.sumOf { it.revenue },
            "vat" to days.sumOf { it.vat },
        )

    /**
     * [available] rooms of each business date, out-of-order rooms left out (contract 08 §1, B57). B75: rooms sold are
     * distinct rooms with an overnight night, ADR and RevPAR use the overnight room revenue; day-use (HOUR) stays are
     * counted and earned apart, and the total room revenue (overnight + day use) is the daily revenue report's room
     * column.
     */
    fun occupancy(
        range: ReportRange,
        days: List<OccupancyDayFact>,
        available: Map<LocalDate, Long?>,
    ): Report {
        val columns =
            listOf(
                text("date", "Ngày"),
                number("sold", "Phòng bán"),
                number("available", "Phòng sẵn có"),
                percent("occupancy", "Công suất phòng (OCC)"),
                money("adr", "Giá phòng bình quân (ADR)"),
                money("revpar", "Tiền phòng trên phòng sẵn có (RevPAR)"),
                number("dayUse", "Lượt trong ngày"),
                money("overnightRevenue", "Tiền phòng qua đêm"),
                money("dayUseRevenue", "Tiền phòng trong ngày"),
                money("roomRevenue", "Tiền phòng"),
            )
        val byDate = days.associateBy { it.date }
        val facts = range.dates.map { byDate[it] ?: OccupancyDayFact(it, 0, 0) }
        val rows = facts.map { occupancyRow(it, available[it.date]) + ("date" to it.date.toString()) }
        val totals =
            occupancyRow(
                OccupancyDayFact(
                    range.from,
                    facts.sumOf { it.sold },
                    facts.sumOf { it.revenue },
                    facts.sumOf { it.dayUse },
                    facts.sumOf { it.dayUseRevenue },
                ),
                if (facts.any { available[it.date] == null }) null else facts.sumOf { requireNotNull(available[it.date]) },
            )
        return Report(ReportDefinition.OCCUPANCY, range, columns, rows.map { row -> columns.associate { it.key to row[it.key] } }, totals)
    }

    /** The occupancy report's cells of one date, or of the summed facts for the total row (B75). */
    fun occupancyRow(
        fact: OccupancyDayFact,
        available: Long?,
    ): Map<String, Any?> =
        occupancyRow(fact.sold, available, fact.revenue) +
            mapOf(
                "dayUse" to fact.dayUse,
                "overnightRevenue" to fact.revenue,
                "dayUseRevenue" to fact.dayUseRevenue,
                "roomRevenue" to fact.revenue + fact.dayUseRevenue,
            )

    /**
     * B38: the night audit's figures are built from the cells of the date's daily revenue row and occupancy row, so the
     * audit and the two reports cannot disagree.
     */
    fun nightAuditFigures(
        revenue: Map<String, Long>,
        occupancy: Map<String, Any?>,
    ): NightAuditFigures =
        NightAuditFigures(
            occupancy["sold"] as Long,
            occupancy["available"] as Long?,
            occupancy["occupancy"] as BigDecimal?,
            occupancy["adr"] as Long,
            occupancy["revpar"] as Long?,
            revenue.getValue("bookings"),
            revenue.getValue("room"),
            revenue.getValue("service"),
            revenue.getValue("surcharge"),
            revenue.getValue("discount"),
            revenue.getValue("adjustment"),
            revenue.getValue("fees"),
            revenue.getValue("revenue"),
            revenue.getValue("vat"),
            occupancy["dayUse"] as Long,
            occupancy["overnightRevenue"] as Long,
            occupancy["dayUseRevenue"] as Long,
        )

    /**
     * One KPI cell set of contract 08 §1 over overnight [sold] rooms and their [revenue]; totals recompute it from summed
     * counts, never by adding percentages.
     */
    fun occupancyRow(
        sold: Long,
        available: Long?,
        revenue: Long,
    ): Map<String, Any?> =
        mapOf(
            "sold" to sold,
            "available" to available,
            "occupancy" to available?.let { ReportFormulas.occupancy(sold, it) },
            "adr" to ReportFormulas.adr(revenue, sold),
            "revpar" to available?.let { ReportFormulas.revpar(revenue, it) },
        )

    /**
     * Nights sold per room type (contract 08 §1) with the room revenue of the range's stay dates (B38), so the revenue
     * column adds up to the room column of the daily revenue report; day-use revenue counts without a night.
     */
    fun byRoomType(
        range: ReportRange,
        facts: List<RoomTypeNightsFact>,
        revenue: Map<String, Long>,
        roomTypes: List<RoomTypeFact>,
    ): Report {
        val columns = listOf(text("roomType", "Hạng phòng"), number("nights", "Phòng-đêm"), money("revenue", "Tiền phòng"))
        val names = roomTypes.associate { it.id to it.name }
        val nights = facts.groupBy { it.roomTypeId }.mapValues { (_, group) -> group.sumOf { it.nights } }
        val rows =
            (nights.keys + revenue.keys)
                .filter { (nights[it] ?: 0) > 0 || (revenue[it] ?: 0) != 0L }
                .sortedWith(compareByDescending<String> { revenue[it] ?: 0 }.thenBy { names[it] ?: it })
                .map { mapOf("roomType" to (names[it] ?: UNKNOWN), "nights" to (nights[it] ?: 0L), "revenue" to (revenue[it] ?: 0L)) }
        return Report(ReportDefinition.BY_ROOM_TYPE, range, columns, rows, sums(columns, rows))
    }

    /**
     * B38: the range's revenue per booking source on the stay-night basis of the daily revenue report, so its total is
     * that report's total; money collected is a cash figure of the cash shifts, not of this report.
     */
    fun bySource(
        range: ReportRange,
        revenues: List<AccountRevenue>,
    ): Report {
        val columns =
            listOf(
                text("source", "Nguồn"),
                number("bookings", "Số đặt phòng / lưu trú"),
                money("revenue", "Doanh thu"),
                money("vat", "VAT trên doanh thu"),
            )
        val rows =
            revenues
                .groupBy { it.account.source }
                .map { (source, group) ->
                    mapOf(
                        "source" to source,
                        "bookings" to group.size.toLong(),
                        "revenue" to group.sumOf { it.revenue },
                        "vat" to group.sumOf { it.vat },
                    )
                }.sortedWith(compareByDescending<Map<String, Any?>> { it["revenue"] as Long }.thenBy { it["source"] as String })
        return Report(ReportDefinition.BY_SOURCE, range, columns, rows, sums(columns, rows))
    }

    fun services(
        range: ReportRange,
        sales: List<ServiceSaleFact>,
    ): Report {
        val columns =
            listOf(text("item", "Món"), number("qty", "Số lượng"), money("revenue", "Tiền dịch vụ"), money("vat", "VAT trên doanh thu"))
        val rows =
            sales
                .sortedWith(compareByDescending<ServiceSaleFact> { it.revenue }.thenBy { it.name })
                .map { mapOf("item" to it.name, "qty" to it.qty, "revenue" to it.revenue, "vat" to it.vat) }
        return Report(ReportDefinition.SERVICES, range, columns, rows, sums(columns, rows))
    }

    /** Issued adds manual issues and consumption by service orders; the stock value uses the last purchase cost. */
    fun inventory(
        range: ReportRange,
        items: List<StockFact>,
    ): Report {
        val columns =
            listOf(
                text("item", "Mặt hàng"),
                number("stock", "Tồn cuối kỳ"),
                number("received", "Nhập"),
                number("issued", "Xuất"),
                money("value", "Giá trị tồn"),
            )
        val rows =
            items.sortedBy { it.name }.map {
                mapOf(
                    "item" to it.name,
                    "stock" to it.stock,
                    "received" to it.received,
                    "issued" to it.issued + it.consumed,
                    "value" to it.stock * (it.lastUnitCost ?: 0),
                )
            }
        return Report(ReportDefinition.INVENTORY, range, columns, rows, sums(columns, rows))
    }

    /**
     * Per booker of the bookings that earned revenue in the range (B38 stay-night basis, as [bySource]): stays are the
     * checked-in or checked-out ones among them, nights their business nights, revenue what all of them earned in the
     * range, cancellation and no-show fees included (B72).
     */
    fun guests(
        range: ReportRange,
        revenues: List<AccountRevenue>,
        guests: List<GuestFact>,
    ): Report {
        val columns =
            listOf(
                text("guest", "Khách"),
                text("phone", "Số điện thoại"),
                number("stays", "Lượt lưu trú ghi nhận"),
                number("nights", "Đêm theo hồ sơ"),
                money("revenue", "Doanh thu"),
            )
        val byId = guests.associateBy { it.id }
        val rows =
            revenues
                .groupBy { it.account.bookerGuestId }
                .map { (guestId, group) ->
                    val stays = group.map { it.account }.filter { it.stayed }
                    mapOf(
                        "guest" to (byId[guestId]?.name ?: UNKNOWN),
                        "phone" to byId[guestId]?.phone,
                        "stays" to stays.size.toLong(),
                        "nights" to stays.sumOf { it.nights.toLong() },
                        "revenue" to group.sumOf { it.revenue },
                    )
                }.sortedWith(compareByDescending<Map<String, Any?>> { it["revenue"] as Long }.thenBy { it["guest"] as String })
        return Report(ReportDefinition.GUESTS, range, columns, rows, sums(columns, rows))
    }

    fun debts(
        range: ReportRange,
        debts: List<DebtFact>,
    ): Report {
        val columns =
            listOf(
                ReportColumn("kind", "Loại", ReportColumnKind.TEXT, mapOf("AR" to "Phải thu", "AP" to "Phải trả")),
                text("party", "Đối tác"),
                money("total", "Tổng"),
                money("settled", "Đã trả"),
                money("remaining", "Còn lại"),
                ReportColumn("agingBucket", "Nhóm tuổi nợ", ReportColumnKind.TEXT, AGING_BUCKETS),
                text("dueDate", "Hạn"),
            )
        val rows =
            debts
                .sortedWith(compareBy<DebtFact> { it.kind }.thenBy { it.dueDate ?: LocalDate.MAX }.thenBy { it.partyName })
                .map {
                    mapOf(
                        "kind" to it.kind,
                        "party" to it.partyName,
                        "total" to it.total,
                        "settled" to it.settled,
                        "remaining" to it.remaining,
                        "agingBucket" to it.agingBucket,
                        "dueDate" to it.dueDate?.toString(),
                    )
                }
        return Report(ReportDefinition.DEBTS, range, columns, rows, sums(columns, rows))
    }

    /** [openers] name the staff who opened a shift; other actors show their type. */
    fun cashShifts(
        range: ReportRange,
        shifts: List<CashShiftFact>,
        openers: Map<String, String>,
    ): Report {
        val columns =
            listOf(
                text("date", "Ngày"),
                text("openedBy", "Người mở ca"),
                money("openingCash", "Đầu ca"),
                money("expectedCash", "Dự kiến"),
                money("countedCash", "Đếm thực tế"),
                money("variance", "Chênh lệch"),
            )
        val rows =
            shifts.sortedWith(compareBy<CashShiftFact> { it.businessDate }.thenBy { it.openedAt }).map {
                mapOf(
                    "date" to it.businessDate.toString(),
                    "openedBy" to (openers[it.openedBy.id] ?: it.openedBy.type),
                    "openingCash" to it.openingCash,
                    "expectedCash" to it.expectedCash,
                    "countedCash" to (it.countedCash ?: 0L),
                    "variance" to (it.variance ?: 0L),
                )
            }
        return Report(ReportDefinition.CASH_SHIFTS, range, columns, rows, sums(columns, rows))
    }

    fun vouchers(
        range: ReportRange,
        usage: List<VoucherUsageFact>,
    ): Report {
        val columns =
            listOf(text("code", "Mã"), text("type", "Loại"), number("uses", "Số lần dùng"), money("discount", "Tổng giảm"))
        val rows =
            usage
                .sortedBy { it.code }
                .map { mapOf("code" to it.code, "type" to it.type, "uses" to it.uses, "discount" to it.discount) }
        return Report(ReportDefinition.VOUCHERS, range, columns, rows, sums(columns, rows))
    }

    fun tax(
        range: ReportRange,
        invoices: List<IssuedInvoiceFact>,
    ): Report {
        val columns =
            listOf(
                text("date", "Ngày"),
                text("invoiceNo", "Số hóa đơn"),
                text("buyer", "Người mua"),
                money("baseAmount", "Trước thuế"),
                percent("vatPercent", "Thuế suất (%)"),
                money("vatAmount", "Tiền thuế"),
                money("total", "Tổng"),
            )
        val rows =
            invoices.sortedWith(compareBy<IssuedInvoiceFact> { it.issuedOn }.thenBy { it.invoiceNo.orEmpty() }).map {
                mapOf(
                    "date" to it.issuedOn.toString(),
                    "invoiceNo" to it.invoiceNo,
                    "buyer" to it.buyerName,
                    "baseAmount" to it.baseAmount,
                    "vatPercent" to it.vatPercent.toLong(),
                    "vatAmount" to it.vatAmount,
                    "total" to it.total,
                )
            }
        // A summed tax rate means nothing; the total row leaves it out.
        return Report(ReportDefinition.TAX, range, columns, rows, sums(columns, rows) - "vatPercent")
    }

    /** Sums every count and money column. */
    private fun sums(
        columns: List<ReportColumn>,
        rows: List<Map<String, Any?>>,
    ): Map<String, Any?> =
        columns
            .filter { it.kind == ReportColumnKind.NUMBER || it.kind == ReportColumnKind.MONEY }
            .associate { column -> column.key to rows.sumOf { (it[column.key] as? Long) ?: 0L } }

    private fun text(
        key: String,
        label: String,
    ) = ReportColumn(key, label, ReportColumnKind.TEXT)

    private fun number(
        key: String,
        label: String,
    ) = ReportColumn(key, label, ReportColumnKind.NUMBER)

    private fun money(
        key: String,
        label: String,
    ) = ReportColumn(key, label, ReportColumnKind.MONEY)

    private fun percent(
        key: String,
        label: String,
    ) = ReportColumn(key, label, ReportColumnKind.PERCENT)
}
