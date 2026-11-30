package com.diid.stayflow.reporting

import com.diid.stayflow.reporting.adapter.outbound.xlsx.PoiReportWorkbook
import com.diid.stayflow.reporting.domain.exception.ReportingFailure
import com.diid.stayflow.reporting.domain.exception.ReportingFailureKind
import com.diid.stayflow.reporting.domain.model.ActorFact
import com.diid.stayflow.reporting.domain.model.CashShiftFact
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.InHouseBookingFact
import com.diid.stayflow.reporting.domain.model.IssuedInvoiceFact
import com.diid.stayflow.reporting.domain.model.NightAuditKind
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.OutOfOrderFact
import com.diid.stayflow.reporting.domain.model.PendingInvoiceFact
import com.diid.stayflow.reporting.domain.model.PostedChargeFact
import com.diid.stayflow.reporting.domain.model.ReportColumnKind
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomActiveFact
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomChargeFact
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.ServiceSaleFact
import com.diid.stayflow.reporting.domain.model.StaleTaskFact
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import com.diid.stayflow.reporting.domain.model.StockFact
import com.diid.stayflow.reporting.domain.model.VoucherUsageFact
import com.diid.stayflow.reporting.domain.service.AccountRevenue
import com.diid.stayflow.reporting.domain.service.DashboardCalculator
import com.diid.stayflow.reporting.domain.service.NightAuditInput
import com.diid.stayflow.reporting.domain.service.NightAuditor
import com.diid.stayflow.reporting.domain.service.ReportBuilders
import com.diid.stayflow.reporting.domain.service.ReportFormulas
import com.diid.stayflow.reporting.domain.service.RevenueRecognition
import com.diid.stayflow.reporting.domain.service.RoomAvailability
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

class ReportingDomainTest {
    private val day = LocalDate.parse("2026-09-01")
    private val range = ReportRange(day, day.plusDays(2))

    private fun booking(
        id: String,
        status: String = "CHECKED_OUT",
        source: String = "DIRECT",
        guest: String = "g-1",
        nights: Int = 2,
    ) = RevenueAccountFact(id, status, source, guest, nights)

    @Test fun `occupancy adr and revpar round half up and treat zero denominators as zero`() {
        assertEquals(BigDecimal("66.7"), ReportFormulas.occupancy(2, 3))
        assertEquals(BigDecimal("0.0"), ReportFormulas.occupancy(5, 0))
        assertEquals(333_334L, ReportFormulas.adr(1_000_001, 3))
        assertEquals(0L, ReportFormulas.adr(1_000, 0))
        assertEquals(250_000L, ReportFormulas.revpar(1_000_000, 4))
        assertEquals(0L, ReportFormulas.revpar(1_000_000, 0))
    }

    @Test fun `ranges default to thirty days ending today and stop at 366 days`() {
        val today = LocalDate.parse("2026-09-25")
        assertEquals(ReportRange(LocalDate.parse("2026-08-27"), today), ReportRange.of(null, null, today))
        assertEquals(ReportRange(LocalDate.parse("2026-09-01"), today), ReportRange.of(LocalDate.parse("2026-09-01"), null, today))
        assertEquals(366, ReportRange(LocalDate.parse("2025-01-01"), LocalDate.parse("2026-01-01")).dates.size)
        for ((from, to) in listOf("2025-01-01" to "2026-01-02", "2026-09-02" to "2026-09-01")) {
            val failure = assertThrows(ReportingFailure::class.java) { ReportRange(LocalDate.parse(from), LocalDate.parse(to)) }
            assertEquals("REPORTING_INVALID_INPUT", failure.code)
            assertEquals(mapOf("field" to "to"), failure.params)
        }
        val unknown = assertThrows(ReportingFailure::class.java) { ReportDefinition.of("payroll") }
        assertEquals(ReportingFailureKind.NOT_FOUND, unknown.kind)
        assertEquals(12, ReportDefinition.entries.size)
    }

    @Test fun `revenue is recognized per stay date and lines on the date they are posted`() {
        val bookings =
            listOf(
                booking("b-1"),
                booking("b-2", status = "CHECKED_IN"),
                booking("b-3", status = "CANCELLED", source = "AGODA"),
                booking("b-4", status = "NO_SHOW"),
            ).associateBy { it.id }
        val stays =
            listOf(
                StayRevenueFact("b-1", "rt-1", day.minusDays(1), 300_000),
                StayRevenueFact("b-1", "rt-1", day, 300_000),
                StayRevenueFact("b-1", "rt-1", day.plusDays(1), 400_000),
                StayRevenueFact("b-2", "rt-2", day.plusDays(2), 500_000),
            )
        val lines =
            listOf(
                PostedChargeFact("b-1", day.plusDays(1), "SERVICE", 150_000, 12_000),
                PostedChargeFact("b-1", day.plusDays(1), "SURCHARGE", 50_000, 4_000),
                PostedChargeFact("b-1", day.plusDays(2), "ADJUSTMENT", -20_000, 0),
                PostedChargeFact("b-2", day.plusDays(2), "EXTRA", 30_000, 2_400),
                PostedChargeFact("b-2", day.plusDays(2), "CANCELLATION_FEE", 100_000, 0),
                // B72: fees are revenue on their posting date whatever the booking's status, net of their waivers.
                PostedChargeFact("b-3", day, "CANCELLATION_FEE", 200_000, 0),
                PostedChargeFact("b-4", day.plusDays(1), "CANCELLATION_FEE", 150_000, 0),
                PostedChargeFact("b-4", day.plusDays(2), "ADJUSTMENT", -50_000, 0, feeWaiver = true),
                // Only fees count for a booking that never stayed.
                PostedChargeFact("b-3", day, "SERVICE", 99_000, 7_920),
            )
        // b-1's folio: 1 000 000 room, 100 000 discount, VAT 8% on the net. b-2 has no room line yet.
        val rooms = listOf(RoomChargeFact("b-1", 1_000_000, 80_000, -100_000, -8_000))
        val daily = ReportBuilders.revenueDaily(range, RevenueRecognition.days(range, stays, lines, rooms, bookings))
        assertEquals(
            listOf(
                mapOf(
                    "period" to "2026-09-01",
                    "bookings" to 2L,
                    "room" to 300_000L,
                    "service" to 0L,
                    "surcharge" to 0L,
                    "discount" to 30_000L,
                    "adjustment" to 0L,
                    "fees" to 200_000L,
                    "revenue" to 470_000L,
                    "vat" to 21_600L,
                ),
                mapOf(
                    "period" to "2026-09-02",
                    "bookings" to 2L,
                    "room" to 400_000L,
                    "service" to 150_000L,
                    "surcharge" to 50_000L,
                    "discount" to 40_000L,
                    "adjustment" to 0L,
                    "fees" to 150_000L,
                    "revenue" to 710_000L,
                    "vat" to 44_800L,
                ),
                // b-2's fee and b-4's waiver share the fee column; a manual adjustment keeps its own.
                mapOf(
                    "period" to "2026-09-03",
                    "bookings" to 3L,
                    "room" to 500_000L,
                    "service" to 30_000L,
                    "surcharge" to 0L,
                    "discount" to 0L,
                    "adjustment" to -20_000L,
                    "fees" to 50_000L,
                    "revenue" to 560_000L,
                    "vat" to 2_400L,
                ),
            ),
            daily.rows,
        )
        assertEquals(
            listOf("period", "bookings", "room", "service", "surcharge", "discount", "adjustment", "fees", "revenue", "vat"),
            daily.columns.map { it.key },
        )

        // Revenue is the sum of its columns on every row and the total row (B72).
        fun columnsSum(row: Map<String, Any?>) =
            listOf("room", "service", "surcharge", "adjustment", "fees").sumOf { row[it] as Long } - row["discount"] as Long
        for (row in daily.rows + daily.totals) assertEquals(row["revenue"], columnsSum(row))
        // b-1 stays on two of the dates but is one booking of the range.
        assertEquals(
            mapOf("bookings" to 4L, "room" to 1_200_000L, "fees" to 400_000L, "revenue" to 1_740_000L),
            daily.totals.filterKeys { it in setOf("bookings", "room", "fees", "revenue") },
        )

        // Over its whole stay a booking adds up to its folio exactly.
        val stay = ReportRange(day.minusDays(1), day.plusDays(1))
        val monthly = ReportBuilders.revenueMonthly(stay, RevenueRecognition.days(stay, stays, lines, rooms, bookings))
        assertEquals(listOf("2026-08", "2026-09"), monthly.rows.map { it["period"] })
        assertEquals(
            mapOf("room" to 300_000L, "discount" to 30_000L, "revenue" to 270_000L),
            monthly.rows[0].filterKeys { it in setOf("room", "discount", "revenue") },
        )
        assertEquals(
            mapOf(
                "room" to 1_000_000L,
                "discount" to 100_000L,
                "service" to 150_000L,
                "surcharge" to 50_000L,
                "fees" to 350_000L,
                "vat" to 88_000L,
            ),
            monthly.totals.filterKeys { it in setOf("room", "discount", "service", "surcharge", "fees", "vat") },
        )
        for (row in monthly.rows + monthly.totals) assertEquals(row["revenue"], columnsSum(row))

        // Room revenue per room type covers the range's dates only and adds up to the daily room column.
        assertEquals(mapOf("rt-1" to 700_000L, "rt-2" to 500_000L), RevenueRecognition.roomByType(range, stays, bookings))

        // Per booking, the same shares of the range: they add up to the daily report's revenue and VAT.
        val perBooking = RevenueRecognition.bookings(range, stays, lines, rooms, bookings)
        assertEquals(
            listOf(
                AccountRevenue(bookings.getValue("b-1"), 810_000, 66_400),
                AccountRevenue(bookings.getValue("b-2"), 630_000, 2_400),
                AccountRevenue(bookings.getValue("b-3"), 200_000, 0),
                AccountRevenue(bookings.getValue("b-4"), 100_000, 0),
            ),
            perBooking,
        )
        assertEquals(daily.totals["revenue"], perBooking.sumOf { it.revenue })
        assertEquals(daily.totals["vat"], perBooking.sumOf { it.vat })
        val sources = ReportBuilders.bySource(range, perBooking)
        assertEquals(daily.totals.filterKeys { it in setOf("bookings", "revenue") }, sources.totals.filterKeys { it != "vat" })
        assertEquals(
            listOf(mapOf("source" to "DIRECT", "bookings" to 3L), mapOf("source" to "AGODA", "bookings" to 1L)),
            sources.rows.map { it.filterKeys { key -> key in setOf("source", "bookings") } },
        )
        // A booker's stays and nights are the bookings that stayed; their revenue includes the fees of the others.
        val guests = ReportBuilders.guests(range, perBooking, listOf(GuestFact("g-1", "Nguyễn An", "0901000001")))
        assertEquals(
            mapOf("guest" to "Nguyễn An", "phone" to "0901000001", "stays" to 2L, "nights" to 4L, "revenue" to 1_740_000L),
            guests.rows.single(),
        )
    }

    @Test fun `a discount spread over even nights keeps every dong`() {
        val bookings = mapOf("b-1" to booking("b-1"))
        val stays = (0L..2L).map { StayRevenueFact("b-1", "rt-1", day.plusDays(it), 333_333) }
        val days = RevenueRecognition.days(range, stays, emptyList(), listOf(RoomChargeFact("b-1", 999_999, 0, -100_000, 0)), bookings)
        assertEquals(listOf(33_333L, 33_334L, 33_333L), days.map { it.discount })
        assertEquals(100_000L, days.sumOf { it.discount })
    }

    @Test fun `out of order rooms at the end of a date are not available that date`() {
        val zone = ZoneId.of("Asia/Ho_Chi_Minh")

        fun at(local: String) = LocalDateTime.parse(local).atZone(zone).toInstant()
        val rooms =
            listOf(
                RoomFact(
                    "r-1",
                    "101",
                    true,
                    "READY",
                    capacityKnownFrom = Instant.MIN,
                    activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                ),
                RoomFact(
                    "r-2",
                    "102",
                    true,
                    "READY",
                    capacityKnownFrom = Instant.MIN,
                    activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                ),
                RoomFact(
                    "r-3",
                    "103",
                    true,
                    "MAINTENANCE",
                    capacityKnownFrom = Instant.MIN,
                    activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                ),
                RoomFact("r-4", "104", false, "MAINTENANCE", capacityKnownFrom = Instant.MIN, activePeriods = emptyList()),
            )
        val periods =
            listOf(
                // Out of order over the night of 1 September only.
                OutOfOrderFact("r-1", at("2026-09-01T10:00"), at("2026-09-02T09:00")),
                // Repaired within the day: still for sale that night.
                OutOfOrderFact("r-2", at("2026-09-02T14:00"), at("2026-09-02T16:00")),
                OutOfOrderFact("r-3", at("2026-09-03T08:00"), null),
                // An inactive room is not counted either way.
                OutOfOrderFact("r-4", at("2026-08-01T08:00"), null),
            )
        assertEquals(
            mapOf(day to 2L, day.plusDays(1) to 3L, day.plusDays(2) to 2L),
            RoomAvailability.available(range.dates, rooms, periods, ReportingAccommodation("hotel-a", zone, native = true)),
        )
    }

    @Test fun `capacity follows creation deactivation reactivation and cutoff rather than current active flag`() {
        val hotel = ReportingAccommodation("hotel-a", ZoneId.of("UTC"), native = true)
        val first = LocalDate.parse("2026-09-01")
        val created = Instant.parse("2026-09-02T12:00:00Z")
        val off = Instant.parse("2026-09-04T00:00:00Z")
        val on = Instant.parse("2026-09-05T00:00:00Z")
        val room =
            RoomFact(
                "r",
                "101",
                true,
                "READY",
                created,
                created,
                listOf(RoomActiveFact(created, off), RoomActiveFact(on, null)),
            )
        val dates = (0L..4L).map(first::plusDays)
        assertEquals(listOf(0L, 1L, 0L, 1L, 1L), RoomAvailability.available(dates, listOf(room), emptyList(), hotel).values.toList())
        assertEquals(
            0L,
            RoomAvailability
                .available(
                    listOf(first.plusDays(4)),
                    listOf(room),
                    listOf(OutOfOrderFact("r", on, null)),
                    hotel,
                ).values
                .single(),
        )
        val inactiveNow = room.copy(active = false)
        assertEquals(1L, RoomAvailability.available(listOf(first.plusDays(1)), listOf(inactiveNow), emptyList(), hotel).values.single())
    }

    @Test fun `unknown legacy capacity leaves denominator metrics blank without hiding known sales`() {
        val hotel = ReportingAccommodation("hotel-a", ZoneId.of("UTC"), native = true)
        val room =
            RoomFact(
                "legacy",
                "101",
                true,
                "READY",
                Instant.MIN,
                Instant.parse("2026-09-03T00:00:00Z"),
                listOf(RoomActiveFact(Instant.parse("2026-09-03T00:00:00Z"), null)),
            )
        val available = RoomAvailability.available(range.dates, listOf(room), emptyList(), hotel)
        assertNull(available[day])
        val report = ReportBuilders.occupancy(range, listOf(OccupancyDayFact(day, 1, 100_000)), available)
        assertNull(report.rows.first()["available"])
        assertNull(report.rows.first()["occupancy"])
        assertNull(report.totals["revpar"])
        assertEquals(100_000L, report.rows.first()["adr"])
    }

    @Test fun `occupancy report recomputes the total row from summed counts`() {
        val report =
            ReportBuilders.occupancy(
                range,
                listOf(OccupancyDayFact(day, 2, 1_000_001, 1, 150_000), OccupancyDayFact(day.plusDays(1), 1, 500_000)),
                range.dates.associateWith { 3L },
            )
        assertEquals(
            listOf("date", "sold", "available", "occupancy", "adr", "revpar", "dayUse", "overnightRevenue", "dayUseRevenue", "roomRevenue"),
            report.rows
                .first()
                .keys
                .toList(),
        )
        // R5-12: the day-use columns are labelled in Vietnamese, not "Day use".
        assertEquals(
            listOf("Lượt trong ngày", "Tiền phòng trong ngày"),
            listOf("dayUse", "dayUseRevenue").map { key -> report.columns.single { it.key == key }.label },
        )
        // B75: the day-use stay is counted and earned apart; ADR and RevPAR read the overnight room revenue only.
        assertEquals(
            mapOf(
                "date" to "2026-09-01",
                "sold" to 2L,
                "available" to 3L,
                "occupancy" to BigDecimal("66.7"),
                "adr" to 500_001L,
                "revpar" to 333_334L,
                "dayUse" to 1L,
                "overnightRevenue" to 1_000_001L,
                "dayUseRevenue" to 150_000L,
                "roomRevenue" to 1_150_001L,
            ),
            report.rows.first(),
        )
        assertEquals(BigDecimal("0.0"), report.rows[2]["occupancy"])
        // An out-of-order room on one date leaves that date's available rooms (B57).
        val outOfOrder =
            ReportBuilders.occupancy(
                range,
                listOf(OccupancyDayFact(day, 2, 1_000_001)),
                mapOf(
                    day to 2L,
                    day.plusDays(1) to 3L,
                    day.plusDays(2) to 0L,
                ),
            )
        assertEquals(listOf(2L, 3L, 0L), outOfOrder.rows.map { it["available"] })
        assertEquals(BigDecimal("100.0"), outOfOrder.rows.first()["occupancy"])
        assertEquals(5L, outOfOrder.totals["available"])
        // 3 sold of 9 available, 1 500 001 VND: not the sum or average of the daily percentages.
        assertEquals(
            mapOf(
                "sold" to 3L,
                "available" to 9L,
                "occupancy" to BigDecimal("33.3"),
                "adr" to 500_000L,
                "revpar" to 166_667L,
                "dayUse" to 1L,
                "overnightRevenue" to 1_500_001L,
                "dayUseRevenue" to 150_000L,
                "roomRevenue" to 1_650_001L,
            ),
            report.totals,
        )
    }

    @Test fun `room type source service and guest reports group their facts`() {
        val byType =
            ReportBuilders.byRoomType(
                range,
                listOf(RoomTypeNightsFact("rt-1", 3, 900_000), RoomTypeNightsFact("rt-2", 1, 1_200_000)),
                mapOf("rt-1" to 900_000L, "rt-2" to 1_200_000L, "rt-3" to 50_000L),
                listOf(RoomTypeFact("rt-1", "Deluxe"), RoomTypeFact("rt-2", "Suite"), RoomTypeFact("rt-3", "Day room")),
            )
        // A day-use stay earns room revenue without a night sold (USALI).
        assertEquals(listOf("Suite", "Deluxe", "Day room"), byType.rows.map { it["roomType"] })
        assertEquals(mapOf("roomType" to "Day room", "nights" to 0L, "revenue" to 50_000L), byType.rows.last())
        assertEquals(mapOf("nights" to 4L, "revenue" to 2_150_000L), byType.totals)

        val bookings =
            listOf(
                booking("b-1", source = "AGODA"),
                booking("b-2", guest = "g-2", nights = 1),
                booking("b-3", source = "AGODA", nights = 3),
            ).associateBy { it.id }
        val revenues =
            listOf(
                AccountRevenue(bookings.getValue("b-1"), 1_000_000, 80_000),
                AccountRevenue(bookings.getValue("b-2"), 300_000, 24_000),
                AccountRevenue(bookings.getValue("b-3"), 2_000_000, 160_000),
            )
        val sources = ReportBuilders.bySource(range, revenues)
        assertEquals(listOf("source", "bookings", "revenue", "vat"), sources.columns.map { it.key })
        assertEquals(
            listOf(
                mapOf("source" to "AGODA", "bookings" to 2L, "revenue" to 3_000_000L, "vat" to 240_000L),
                mapOf("source" to "DIRECT", "bookings" to 1L, "revenue" to 300_000L, "vat" to 24_000L),
            ),
            sources.rows,
        )
        assertEquals(
            sources.rows.map { listOf(it["source"], it["bookings"], it["revenue"]) },
            DashboardCalculator.sources(revenues).map { listOf(it.source, it.bookings, it.revenue) },
        )
        val guests = ReportBuilders.guests(range, revenues, listOf(GuestFact("g-1", "Nguyễn An", "0901000001")))
        assertEquals(
            mapOf("guest" to "Nguyễn An", "phone" to "0901000001", "stays" to 2L, "nights" to 5L, "revenue" to 3_000_000L),
            guests.rows.first(),
        )
        assertEquals(mapOf("stays" to 3L, "nights" to 6L, "revenue" to 3_300_000L), guests.totals)

        val services =
            ReportBuilders.services(range, listOf(ServiceSaleFact("Nước", 4, 80_000, 6_400), ServiceSaleFact("Giặt", 1, 100_000)))
        assertEquals(listOf("item", "qty", "revenue", "vat"), services.columns.map { it.key })
        assertEquals(listOf("Giặt", "Nước"), services.rows.map { it["item"] })
        assertEquals(mapOf("qty" to 5L, "revenue" to 180_000L, "vat" to 6_400L), services.totals)
    }

    @Test fun `inventory debts cash shift voucher and tax reports keep their columns`() {
        val inventory =
            ReportBuilders.inventory(
                range,
                listOf(StockFact("Nước", true, 10, 12, 1, 3, 15_000, false), StockFact("Khăn", true, 2, 0, 0, 0, null, true)),
            )
        assertEquals(
            mapOf("item" to "Nước", "stock" to 10L, "received" to 12L, "issued" to 4L, "value" to 150_000L),
            inventory.rows[1],
        )
        assertEquals(0L, inventory.rows[0]["value"])

        val debts =
            ReportBuilders.debts(
                range,
                listOf(DebtFact("AR", "Công ty A", 500_000, 200_000, 300_000, "current", LocalDate.parse("2026-10-01"))),
            )
        assertEquals("2026-10-01", debts.rows.single()["dueDate"])
        assertEquals("AR", debts.rows.single()["kind"], "rows keep the code; clients and the workbook label it")
        assertEquals(mapOf("AR" to "Phải thu", "AP" to "Phải trả"), debts.columns.single { it.key == "kind" }.codes)
        // B94: every Finance aging code has a label with its days.
        assertEquals(
            listOf("Chưa đến hạn", "Quá hạn 1–30 ngày", "Quá hạn 31–60 ngày", "Quá hạn 61–90 ngày", "Quá hạn trên 90 ngày"),
            listOf("current", "1-30", "31-60", "61-90", "90+").map { debts.columns.single { it.key == "agingBucket" }.codes[it] },
        )
        XSSFWorkbook(PoiReportWorkbook().render(debts).inputStream()).use { workbook ->
            val row = workbook.getSheetAt(0).getRow(4)
            assertEquals("Phải thu", row.getCell(0).stringCellValue)
            assertEquals("Chưa đến hạn", row.getCell(5).stringCellValue)
        }
        // B95: an empty report has no total row.
        XSSFWorkbook(PoiReportWorkbook().render(ReportBuilders.debts(range, emptyList())).inputStream()).use { workbook ->
            assertEquals(3, workbook.getSheetAt(0).lastRowNum)
        }
        assertEquals(mapOf("total" to 500_000L, "settled" to 200_000L, "remaining" to 300_000L), debts.totals)

        val opened = Instant.parse("2026-09-01T01:00:00Z")
        val shifts =
            ReportBuilders.cashShifts(
                range,
                listOf(
                    CashShiftFact("s-1", day, ActorFact("STAFF", "st-1"), opened, 1_000_000, 1_500_000, 1_490_000, -10_000),
                    CashShiftFact("s-2", day, ActorFact("OWNER", "own-1"), opened.plusSeconds(60), 0, 0, null, null),
                ),
                mapOf("st-1" to "Lan"),
            )
        assertEquals(listOf("Lan", "OWNER"), shifts.rows.map { it["openedBy"] })
        assertEquals(-10_000L, shifts.totals["variance"])

        val vouchers = ReportBuilders.vouchers(range, listOf(VoucherUsageFact("SUMMER", "PERCENT", 2, 120_000)))
        assertEquals(mapOf("uses" to 2L, "discount" to 120_000L), vouchers.totals)

        val tax =
            ReportBuilders.tax(
                range,
                listOf(
                    IssuedInvoiceFact(day, "0000002", "Công ty B", 1_000_000, 8, 80_000, 1_080_000),
                    IssuedInvoiceFact(day, "0000001", "Khách lẻ", 500_000, 10, 50_000, 550_000),
                ),
            )
        assertEquals(listOf("0000001", "0000002"), tax.rows.map { it["invoiceNo"] })
        // R5-01: the rate is a percent column, so clients write "8%".
        assertEquals(ReportColumnKind.PERCENT, tax.columns.single { it.key == "vatPercent" }.kind)
        assertEquals(mapOf("baseAmount" to 1_500_000L, "vatAmount" to 130_000L, "total" to 1_630_000L), tax.totals)
    }

    @Test fun `dashboard kpi uses the report formulas and counts active rooms`() {
        val week = ReportRange(day, day.plusDays(6))
        val kpi = DashboardCalculator.kpi(week, listOf(OccupancyDayFact(day, 2, 1_000_000, 1, 200_000)), week.dates.associateWith { 4L })
        assertEquals(7, kpi.days.size)
        assertEquals(1L to 200_000L, kpi.dayUse to kpi.dayUseRevenue)
        assertEquals(1L to 200_000L, kpi.days.first().dayUse to kpi.days.first().dayUseRevenue)
        assertEquals(BigDecimal("50.0"), kpi.days.first().occupancy)
        assertEquals(28L, kpi.available)
        assertEquals(BigDecimal("7.1"), kpi.occupancy)
        assertEquals(500_000L, kpi.adr)
        assertEquals(35_714L, kpi.revpar)

        val rooms =
            DashboardCalculator.rooms(
                listOf(
                    RoomFact(
                        "r-1",
                        "101",
                        true,
                        "OCCUPIED",
                        capacityKnownFrom = Instant.MIN,
                        activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                    ),
                    RoomFact(
                        "r-2",
                        "102",
                        true,
                        "MAINTENANCE",
                        capacityKnownFrom = Instant.MIN,
                        activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                    ),
                    RoomFact("r-3", "103", false, "READY", capacityKnownFrom = Instant.MIN, activePeriods = emptyList()),
                ),
                listOf(RoomBookingFact("r-1", setOf("DEPARTING"), emptyList()), RoomBookingFact("r-3", setOf("ARRIVING"), emptyList())),
            )
        assertEquals(2L, rooms.total)
        assertEquals(mapOf("MAINTENANCE" to 1L, "OCCUPIED" to 1L), rooms.byStatus)
        assertEquals(mapOf("DEPARTING" to 1L), rooms.byBusinessState)
    }

    @Test fun `night audit lists the six read-only checks`() {
        val now = Instant.parse("2026-09-25T15:00:00Z")
        val date = LocalDate.parse("2026-09-25")
        val figures =
            ReportBuilders.nightAuditFigures(
                ReportBuilders.revenueRow(emptyList()),
                ReportBuilders.occupancyRow(OccupancyDayFact(date, 1, 500_000, 2, 300_000), 4),
            )
        assertEquals(
            listOf(0L, 2L, 500_000L, 300_000L),
            listOf(figures.fees, figures.dayUse, figures.overnightRevenue, figures.dayUseRevenue),
        )
        val audit =
            NightAuditor.audit(
                NightAuditInput(
                    date,
                    now,
                    now,
                    listOf(
                        RoomFact(
                            "r-1",
                            "101",
                            true,
                            "OCCUPIED",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                        RoomFact(
                            "r-2",
                            "102",
                            true,
                            "OCCUPIED",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                        RoomFact(
                            "r-3",
                            "103",
                            true,
                            "READY",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                        RoomFact(
                            "r-4",
                            "104",
                            true,
                            "OCCUPIED",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                    ),
                    listOf(
                        RoomBookingFact(
                            "r-3",
                            setOf("OVERDUE"),
                            listOf(InHouseBookingFact("b-3", "BK26-0003", true, now.minusSeconds(3600))),
                        ),
                        RoomBookingFact(
                            "r-4",
                            setOf("DEPARTING"),
                            listOf(InHouseBookingFact("b-4", "BK26-0004", false, now.plusSeconds(3600))),
                        ),
                    ),
                    setOf("r-2"),
                    listOf(StaleTaskFact("t-1", "r-3", now.minusSeconds(90_000))),
                    CashShiftFact("s-1", date.minusDays(1), ActorFact("STAFF", "st-1"), now.minusSeconds(100_000), 0, 0, null, null),
                    listOf(
                        PendingInvoiceFact("e-1", "HD-1", "PROCESSING", now.minusSeconds(90_000)),
                        PendingInvoiceFact("e-2", "HD-2", "AWAITING_SIGNATURE", now.minusSeconds(3_600)),
                    ),
                    figures,
                ),
            )
        assertEquals(
            listOf(
                NightAuditKind.OCCUPIED_NO_GUEST to "101",
                NightAuditKind.AVAILABLE_WITH_GUEST to "103",
                NightAuditKind.HOUSEKEEPING_OVER_24H to "103",
                NightAuditKind.OVERDUE_CHECKOUT to "103",
                NightAuditKind.CASH_SHIFT_NOT_CLOSED to null,
                NightAuditKind.EINVOICE_STUCK to null,
            ),
            audit.items.map { it.kind to it.roomCode },
        )
        assertEquals(listOf("t-1", "s-1", "e-1"), audit.items.mapNotNull { it.referenceId })
        assertEquals(NightAuditKind.entries.associateWith { 1L }, audit.summary)
        assertEquals(figures, audit.figures)

        val clean =
            NightAuditor.audit(
                NightAuditInput(date, now, now, emptyList(), emptyList(), emptySet(), emptyList(), null, emptyList(), figures),
            )
        assertEquals(0, clean.items.size)
    }

    @Test fun `night audit keeps actual reservation codes separate from booking provenance for live and overdue items`() {
        val date = LocalDate.parse("2026-09-24")
        val now = Instant.parse("2026-09-24T10:00:00Z")
        val due = now.minusSeconds(3600)
        val figures =
            ReportBuilders.nightAuditFigures(
                ReportBuilders.revenueRow(emptyList()),
                ReportBuilders.occupancyRow(OccupancyDayFact(date, 0, 0, 0, 0), 1),
            )
        val cases =
            listOf(
                InHouseBookingFact("b-1", "BK26-0001", true, due, "r-1", "ACTUAL01") to "ACTUAL01",
                InHouseBookingFact("b-2", "BK26-0002", true, due, "r-2") to null,
                InHouseBookingFact(null, "NATIVE01", true, due, "r-3") to "NATIVE01",
                InHouseBookingFact(null, "NATIVE02", true, due, "r-4", "ACTUAL02") to "ACTUAL02",
                InHouseBookingFact("b-5", "BK26-0005", true, due) to null,
                InHouseBookingFact(null, "NATIVE03", true, due, reservationCode = "ACTUAL03") to null,
            )
        cases.forEach { (fact, expectedReservationCode) ->
            val audit =
                NightAuditor.audit(
                    NightAuditInput(
                        date,
                        now,
                        now,
                        listOf(RoomFact("room-1", "101", true, "READY")),
                        listOf(RoomBookingFact("room-1", emptySet(), listOf(fact))),
                        emptySet(),
                        emptyList(),
                        null,
                        emptyList(),
                        figures,
                    ),
                )
            assertEquals(listOf(NightAuditKind.AVAILABLE_WITH_GUEST, NightAuditKind.OVERDUE_CHECKOUT), audit.items.map { it.kind })
            audit.items.forEach { item ->
                assertEquals(fact.bookingId, item.bookingId)
                assertEquals(fact.code.takeIf { fact.bookingId != null }, item.bookingCode)
                assertEquals(fact.reservationId, item.reservationId)
                assertEquals(expectedReservationCode, item.reservationCode)
            }
        }
    }

    @Test fun `a closed day's night audit judges as of its end and leaves out the room checks`() {
        val date = LocalDate.parse("2026-09-24")
        val asOf = Instant.parse("2026-09-24T17:00:00Z")
        val now = Instant.parse("2026-09-26T03:00:00Z")
        val figures =
            ReportBuilders.nightAuditFigures(
                ReportBuilders.revenueRow(emptyList()),
                ReportBuilders.occupancyRow(OccupancyDayFact(date, 0, 0, 0, 0), 2),
            )
        val audit =
            NightAuditor.audit(
                NightAuditInput(
                    date,
                    now,
                    asOf,
                    listOf(
                        RoomFact(
                            "r-1",
                            "101",
                            true,
                            "OCCUPIED",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                        RoomFact(
                            "r-2",
                            "102",
                            true,
                            "READY",
                            capacityKnownFrom = Instant.MIN,
                            activePeriods = listOf(RoomActiveFact(Instant.MIN, null)),
                        ),
                    ),
                    listOf(
                        RoomBookingFact("r-2", emptySet(), listOf(InHouseBookingFact("b-2", "BK26-0002", true, asOf.minusSeconds(3_600)))),
                    ),
                    emptySet(),
                    emptyList(),
                    null,
                    listOf(
                        PendingInvoiceFact("e-1", "HD-1", "PROCESSING", asOf.minusSeconds(90_000)),
                        // Stuck for a day by now, but not yet at the end of the audited date.
                        PendingInvoiceFact("e-2", "HD-2", "PROCESSING", asOf.minusSeconds(3_600)),
                    ),
                    figures,
                ),
            )
        assertEquals(asOf, audit.asOf)
        assertEquals(now, audit.generatedAt)
        assertEquals(
            listOf(NightAuditKind.OVERDUE_CHECKOUT to "102", NightAuditKind.EINVOICE_STUCK to null),
            audit.items.map { it.kind to it.roomCode },
        )
        assertEquals(NightAuditKind.entries.toSet(), audit.summary.keys)
    }
}
