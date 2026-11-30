package com.diid.stayflow.reporting

import com.diid.stayflow.reporting.application.port.outbound.ReportingActor
import com.diid.stayflow.reporting.application.port.outbound.ReportingBilling
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingEinvoices
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingInventory
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayArrivals
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayGuests
import com.diid.stayflow.reporting.application.port.outbound.ReportingTasks
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.query.AnalyticsQuery
import com.diid.stayflow.reporting.application.query.DashboardQuery
import com.diid.stayflow.reporting.application.query.NightAuditQuery
import com.diid.stayflow.reporting.application.query.ReportCatalogQuery
import com.diid.stayflow.reporting.application.query.ReportQuery
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind
import com.diid.stayflow.reporting.application.service.ExportReportService
import com.diid.stayflow.reporting.application.service.ListReportsService
import com.diid.stayflow.reporting.application.service.ReadCashAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadDashboardService
import com.diid.stayflow.reporting.application.service.ReadDemandAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadGuestAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadNightAuditService
import com.diid.stayflow.reporting.application.service.ReportRunner
import com.diid.stayflow.reporting.application.service.ReportingAccess
import com.diid.stayflow.reporting.application.service.RunReportService
import com.diid.stayflow.reporting.domain.exception.ReportingFailure
import com.diid.stayflow.reporting.domain.exception.ReportingFailureKind
import com.diid.stayflow.reporting.domain.model.ActorFact
import com.diid.stayflow.reporting.domain.model.BookingAttentionFact
import com.diid.stayflow.reporting.domain.model.CashFacts
import com.diid.stayflow.reporting.domain.model.CashHourFact
import com.diid.stayflow.reporting.domain.model.CashShiftFact
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.InHouseBookingFact
import com.diid.stayflow.reporting.domain.model.InvoiceFacts
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.OpenTaskFacts
import com.diid.stayflow.reporting.domain.model.OutOfOrderFact
import com.diid.stayflow.reporting.domain.model.PostedChargeFact
import com.diid.stayflow.reporting.domain.model.PostedRevenueFacts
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
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.model.StayGuestFact
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import com.diid.stayflow.reporting.domain.model.StockFact
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

class ReportingServiceTest {
    // 2026-09-25T18:30Z is already 2026-09-26 in Hà Nội: every default date must follow the accommodation zone.
    private val now = Instant.parse("2026-09-25T18:30:00Z")
    private val hanoiToday = LocalDate.parse("2026-09-26")
    private val calls = mutableListOf<String>()
    private val permissions = mutableListOf<String>()
    private var denied = false
    private var allowedPermissions: Set<String>? = null

    private val work =
        object : ReportingUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    private val access =
        ReportingAccess(
            { ReportingActor("STAFF", "st-1", "hotel-a") },
            { _, accommodationId, permission ->
                permissions += "$accommodationId:$permission"
                if (denied || accommodationId != "hotel-a" || allowedPermissions?.let { permission !in it } == true) {
                    throw ReportingFailure("REPORTING_FORBIDDEN", ReportingFailureKind.FORBIDDEN, "Forbidden")
                }
            },
            { ReportingAccommodation(it, ZoneId.of("Asia/Ho_Chi_Minh"), native = true) },
            Clock.fixed(now, ZoneOffset.UTC),
        )

    private val bookings =
        object : ReportingBookings {
            override fun occupancy(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
            ): List<OccupancyDayFact> {
                calls += "occupancy:$from..$to"
                return listOf(OccupancyDayFact(to, 1, 600_000, 1, 200_000))
            }

            override fun roomTypeNights(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
            ) = listOf(RoomTypeNightsFact("rt-1", 1, 600_000))

            override fun bookings(
                accommodationId: String,
                bookingIds: Set<String>,
            ) = listOf(
                RevenueAccountFact("b-out", "CHECKED_OUT", "DIRECT", "g-1", 2),
                RevenueAccountFact("b-in", "CHECKED_IN", "BOOKING_COM", "g-2", 1),
                RevenueAccountFact("b-cancelled", "CANCELLED", "DIRECT", "g-1", 1),
            ).filter { it.id in bookingIds }

            override fun roomBookings(accommodationId: String) = listOf(RoomBookingFact("r-1", setOf("DEPARTING"), emptyList()))

            override fun attention(accommodationId: String) =
                listOf(
                    BookingAttentionFact("ARRIVING", true),
                    BookingAttentionFact("ARRIVING", false),
                    BookingAttentionFact("RESERVED", true),
                )

            override fun overdueStays(
                accommodationId: String,
                at: Instant,
            ): List<RoomBookingFact> {
                calls += "overdue:$at"
                return listOf(
                    RoomBookingFact("r-1", emptySet(), listOf(InHouseBookingFact("b-in", "BK26-0002", true, at.minusSeconds(3_600)))),
                )
            }

            override fun stayRevenue(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
            ): List<StayRevenueFact> {
                calls += "stay-revenue:$from..$to"
                return listOf(StayRevenueFact("b-out", "rt-1", to, 500_000), StayRevenueFact("b-in", "rt-1", to, 300_000))
            }
        }

    private val property =
        object : ReportingProperty {
            override fun rooms(accommodationId: String) =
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
                )

            override fun roomTypes(accommodationId: String) = listOf(RoomTypeFact("rt-1", "Deluxe"))

            // Room 102 went out of order at 03:00 on 26 September, Hà Nội time, and still is.
            override fun outOfOrder(
                accommodationId: String,
                from: Instant,
                until: Instant,
            ) = listOf(OutOfOrderFact("r-2", Instant.parse("2026-09-25T20:00:00Z"), null)).filter { it.startedAt.isBefore(until) }
        }

    private var cashHourFacts = emptyList<CashHourFact>()

    private val finance =
        object : ReportingFinance {
            override fun cash(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
                openAt: Instant?,
            ): CashFacts {
                calls += "cash:$from..$to" + openAt?.let { ":$it" }.orEmpty()
                val opened = Instant.parse("2026-09-24T01:00:00Z")
                return CashFacts(
                    listOf(CashShiftFact("s-closed", from, ActorFact("STAFF", "st-1"), opened, 0, 100_000, 100_000, 0)),
                    CashShiftFact("s-open", LocalDate.parse("2026-09-25"), ActorFact("OWNER", "own-1"), opened, 0, 0, null, null),
                )
            }

            override fun unsettledDebts(accommodationId: String) = listOf(DebtFact("AR", "Công ty A", 100, 0, 100, "D0_30", null))

            override fun cashHours(
                accommodationId: String,
                from: Instant,
                until: Instant,
            ): List<CashHourFact> {
                calls += "cash-hours:${hanoiText(from)}..${hanoiText(until)}"
                return cashHourFacts
            }
        }

    private val inventory =
        object : ReportingInventory {
            override fun stock(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
            ) = listOf(StockFact("Nước", true, 1, 0, 0, 0, 10_000, true), StockFact("Cũ", false, 0, 0, 0, 0, null, true))

            override fun serviceSales(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
            ) = listOf(ServiceSaleFact("Nước", 2, 40_000))
        }

    private val billing =
        object : ReportingBilling {
            override fun postedRevenue(
                accommodationId: String,
                from: LocalDate,
                to: LocalDate,
                bookingIds: Set<String>,
            ): PostedRevenueFacts {
                calls += "posted:$from..$to:${bookingIds.sorted()}"
                return PostedRevenueFacts(
                    listOf(PostedChargeFact("b-cancelled", to, "CANCELLATION_FEE", 200_000, 0)),
                    listOf(RoomChargeFact("b-out", 500_000, 40_000, 0, 0), RoomChargeFact("b-in", 300_000, 0, 0, 0)),
                )
            }
        }

    private val runner =
        ReportRunner(
            billing,
            bookings,
            finance,
            inventory,
            property,
            { _, ids ->
                calls += "guests:${ids.sorted()}"
                listOf(GuestFact("g-1", "Nguyễn An", "0901000001"))
            },
            { _, _, _ -> emptyList() },
            { _, _, _, _ -> InvoiceFacts(emptyList(), emptyList()) },
            { _, ids -> ids.associateWith { "Lan" } },
        )

    private fun tasks(stale: List<StaleTaskFact> = emptyList()) =
        ReportingTasks { _, categories, before, openAt ->
            calls += "tasks:${categories.sorted()}:$before" + openAt?.let { ":$it" }.orEmpty()
            OpenTaskFacts(mapOf("house-keeping" to 3L, "maintenance" to 1L), stale)
        }

    private val run = RunReportService(work, access, runner)

    @Test fun `revenue by source counts stay nights and every booking's fees like the daily report`() {
        val report = run.execute(ReportQuery("hotel-a", "by-source", LocalDate.parse("2026-09-01"), LocalDate.parse("2026-09-03")))
        assertEquals(listOf("DIRECT", "BOOKING_COM"), report.rows.map { it["source"] })
        // B72: the cancelled booking's fee is revenue of its posting date, as in the daily report.
        assertEquals(mapOf("bookings" to 3L, "revenue" to 1_000_000L, "vat" to 40_000L), report.totals)
        assertTrue("stay-revenue:2026-09-01..2026-09-03" in calls)
        assertEquals(listOf("hotel-a:reporting.report.read"), permissions)
        val daily = run.execute(ReportQuery("hotel-a", "revenue-daily", LocalDate.parse("2026-09-01"), LocalDate.parse("2026-09-03")))
        assertEquals(daily.totals.filterKeys { it in report.totals }, report.totals)
        assertEquals(200_000L, daily.totals["fees"])
    }

    @Test fun `a report without dates covers the thirty business dates ending today in the accommodation zone`() {
        val report = run.execute(ReportQuery("hotel-a", "occupancy"))
        assertEquals(LocalDate.parse("2026-08-28"), report.from)
        assertEquals(hanoiToday, report.to)
        assertEquals(30, report.rows.size)
        assertEquals("percent", report.columns.first { it.key == "occupancy" }.kind)
        // Two active rooms on each of 30 dates but the last, when 102 is out of order; one night sold on the last date.
        assertEquals(59L, report.totals["available"])
        assertEquals(1L, report.rows.last()["available"])
        assertEquals(1L, report.totals["sold"])
        assertTrue("occupancy:2026-08-28..2026-09-26" in calls)
    }

    @Test fun `the guests report asks only for the bookers of kept folios`() {
        val report = run.execute(ReportQuery("hotel-a", "guests", hanoiToday, hanoiToday))
        assertTrue("guests:[g-1, g-2]" in calls)
        assertEquals(listOf("Nguyễn An", "—"), report.rows.map { it["guest"] })
        // The cancelled booking adds its fee to its booker's revenue, not a stay or nights.
        assertEquals(mapOf("stays" to 2L, "nights" to 3L, "revenue" to 1_000_000L), report.totals)
    }

    @Test fun `authorization runs before the key and the range are checked`() {
        denied = true
        val forbidden =
            assertThrows(ReportingOperationException::class.java) {
                run.execute(ReportQuery("hotel-a", "payroll", LocalDate.parse("2026-09-02"), LocalDate.parse("2026-09-01")))
            }
        assertEquals(ReportingOperationFailureKind.FORBIDDEN, forbidden.kind)
        assertTrue(calls.isEmpty())

        denied = false
        val unknown = assertThrows(ReportingOperationException::class.java) { run.execute(ReportQuery("hotel-a", "payroll")) }
        assertEquals("REPORTING_NOT_FOUND", unknown.code)
        val tooLong =
            assertThrows(ReportingOperationException::class.java) {
                run.execute(ReportQuery("hotel-a", "tax", LocalDate.parse("2025-01-01"), LocalDate.parse("2026-01-02")))
            }
        assertEquals("REPORTING_INVALID_INPUT", tooLong.code)
        assertEquals(mapOf("field" to "to"), tooLong.params)
    }

    @Test fun `low stock inventory drilldown shares dashboard selection and export without changing the normal report`() {
        val day = LocalDate.parse("2026-09-01")
        val query = ReportQuery("hotel-a", "inventory", day, day, lowStock = true)
        val report = RunReportService(work, access, runner).execute(query)
        assertEquals(listOf("Nước"), report.rows.map { it["item"] })
        val normal = RunReportService(work, access, runner).execute(query.copy(lowStock = false))
        assertEquals(setOf("Nước", "Cũ"), normal.rows.map { it["item"] }.toSet())
        var exported: com.diid.stayflow.reporting.domain.model.Report? = null
        ExportReportService(work, access, runner) {
            exported = it
            byteArrayOf(1)
        }.execute(query)
        assertEquals(report.rows, exported!!.rows)
        assertEquals(report.totals, exported!!.totals)
        assertTrue(permissions.contains("hotel-a:reporting.report.read"))
        assertTrue(permissions.contains("hotel-a:reporting.report.export"))
        assertThrows(ReportingOperationException::class.java) {
            RunReportService(work, access, runner).execute(query.copy(key = "debts"))
        }
        denied = true
        assertEquals(
            ReportingOperationFailureKind.FORBIDDEN,
            assertThrows(ReportingOperationException::class.java) {
                RunReportService(work, access, runner).execute(query)
            }.kind,
        )
    }

    @Test fun `listing and exporting need their own permissions`() {
        assertEquals(12, ListReportsService(work, access).execute(ReportCatalogQuery("hotel-a")).size)
        val file =
            ExportReportService(work, access, runner) { "xlsx:${it.definition.key}".toByteArray() }
                .execute(ReportQuery("hotel-a", "cash-shifts", LocalDate.parse("2026-09-01"), LocalDate.parse("2026-09-02")))
        assertEquals("cash-shifts_2026-09-01_2026-09-02.xlsx", file.fileName)
        assertEquals("xlsx:cash-shifts", String(file.content))
        assertEquals(listOf("hotel-a:reporting.report.read", "hotel-a:reporting.report.export"), permissions)
    }

    @Test fun `the dashboard reads seven kpi dates thirty source dates and the current exceptions`() {
        val dashboard =
            ReadDashboardService(work, access, runner, bookings, property, tasks(), finance, inventory)
                .execute(DashboardQuery("hotel-a"))
        assertEquals(hanoiToday, dashboard.date)
        assertEquals(LocalDate.parse("2026-09-20"), dashboard.kpi.from)
        assertEquals(13L, dashboard.kpi.available)
        assertTrue("stay-revenue:2026-08-28..2026-09-26" in calls)
        assertEquals(2L, dashboard.rooms.total)
        assertEquals(
            mapOf("HOUSEKEEPING_OPEN" to 3L, "MAINTENANCE_OPEN" to 1L, "DEBTS_UNSETTLED" to 1L, "STOCK_LOW" to 1L),
            dashboard.exceptions.associate { it.key to it.count },
        )
        assertEquals(
            listOf(
                "ARRIVING" to 2L,
                "DEPARTING" to 0L,
                "OVERDUE" to 0L,
                "RESERVED" to 1L,
                "HOUSEKEEPING_OPEN" to 3L,
                "MAINTENANCE_OPEN" to 1L,
                "DEBTS_UNSETTLED" to 1L,
                "STOCK_LOW" to 1L,
            ),
            dashboard.attention.items.map { it.key to it.count },
        )
        // The chart is the daily revenue report: room revenue of the stays of the date plus the cancellation fee.
        assertEquals(1_000_000L, dashboard.revenue.last().revenue)
        // B75: rooms sold and ADR are overnight; the day-use stay is apart.
        assertEquals(
            listOf(1L, 600_000L, 600_000L, 1L, 200_000L),
            dashboard.kpi.let {
                listOf(it.sold, it.revenue, it.adr, it.dayUse, it.dayUseRevenue)
            },
        )
        assertTrue("stay-revenue:2026-09-20..2026-09-26" in calls)
        assertTrue("posted:2026-09-20..2026-09-26:[b-in, b-out]" in calls)
        // Sources are the by-source report's rows over the thirty dates.
        assertEquals(
            listOf(Triple("DIRECT", 2L, 700_000L), Triple("BOOKING_COM", 1L, 300_000L)),
            dashboard.sources.map { Triple(it.source, it.bookings, it.revenue) },
        )
        assertEquals(
            listOf(
                "hotel-a:reporting.dashboard.read",
                "hotel-a:booking.booking.read",
                "hotel-a:reservation.reservation.read",
                "hotel-a:task.task.read",
                "hotel-a:finance.debt.read",
                "hotel-a:inventory.item.read",
            ),
            permissions,
        )
    }

    @Test fun `dashboard attention contains only cards backed by the actor effective read permissions`() {
        allowedPermissions = setOf("reporting.dashboard.read", "booking.booking.read")

        val attention =
            ReadDashboardService(work, access, runner, bookings, property, tasks(), finance, inventory)
                .execute(DashboardQuery("hotel-a"))
                .attention

        assertEquals(listOf("ARRIVING" to 2L, "RESERVED" to 1L), attention.items.map { it.key to it.count })
    }

    @Test fun `the night audit reads the current state for the requested business date`() {
        val stale = StaleTaskFact("t-1", "r-2", now.minusSeconds(100_000))
        val audit =
            ReadNightAuditService(
                work,
                access,
                runner,
                bookings,
                property,
                { _, roomIds, at ->
                    calls += "stays:${roomIds.sorted()}:$at"
                    emptySet()
                },
                tasks(listOf(stale)),
                finance,
                { _, _, _, _ -> InvoiceFacts(emptyList(), emptyList()) },
            ).execute(NightAuditQuery("hotel-a"))
        assertEquals(hanoiToday, audit.date)
        assertTrue("stays:[r-1]:$now" in calls)
        assertTrue("tasks:[house-keeping]:${now.minusSeconds(86_400)}" in calls)
        assertTrue("cash:2026-09-26..2026-09-26" in calls)
        assertEquals(
            listOf("OCCUPIED_NO_GUEST" to "101", "HOUSEKEEPING_OVER_24H" to "102", "CASH_SHIFT_NOT_CLOSED" to null),
            audit.items.map { it.kind to it.roomCode },
        )
        assertEquals(3L, audit.total)
        assertEquals(listOf("hotel-a:reporting.night_audit.read"), permissions)

        // B38: the audit's figures are the date's cells of the daily revenue and occupancy reports.
        val revenue = run.execute(ReportQuery("hotel-a", "revenue-daily", hanoiToday, hanoiToday)).rows.single()
        val occupancy = run.execute(ReportQuery("hotel-a", "occupancy", hanoiToday, hanoiToday)).rows.single()
        val figures = audit.figures
        assertEquals(
            listOf("sold", "available", "occupancy", "adr", "revpar", "dayUse", "overnightRevenue", "dayUseRevenue").map { occupancy[it] },
            listOf(
                figures.sold,
                figures.available,
                figures.occupancy,
                figures.adr,
                figures.revpar,
                figures.dayUse,
                figures.overnightRevenue,
                figures.dayUseRevenue,
            ),
        )
        assertEquals(
            listOf("bookings", "room", "service", "surcharge", "discount", "adjustment", "fees", "revenue", "vat").map { revenue[it] },
            listOf(
                figures.bookings,
                figures.room,
                figures.service,
                figures.surcharge,
                figures.discount,
                figures.adjustment,
                figures.fees,
                figures.revenue,
                figures.vat,
            ),
        )
        assertEquals(
            listOf(1L, 1L, 200_000L, 1_000_000L, 40_000L),
            listOf(figures.sold, figures.available, figures.fees, figures.revenue, figures.vat),
        )
        // The occupancy report's total room revenue is the daily report's room column.
        assertEquals(revenue["room"], occupancy["roomRevenue"])
    }

    @Test fun `a closed date is audited as of its end and leaves out the room checks`() {
        // 2026-09-25 00:00 in Hà Nội ends the business date 2026-09-24.
        val end = Instant.parse("2026-09-24T17:00:00Z")
        val audit =
            ReadNightAuditService(
                work,
                access,
                runner,
                bookings,
                property,
                { _, _, _ -> error("A closed date has no room status to check") },
                tasks(),
                finance,
                { _, _, _, _ -> InvoiceFacts(emptyList(), emptyList()) },
            ).execute(NightAuditQuery("hotel-a", LocalDate.parse("2026-09-24")))
        assertEquals(end, audit.asOf)
        assertEquals(now, audit.generatedAt)
        assertTrue("overdue:$end" in calls)
        assertTrue("tasks:[house-keeping]:${end.minusSeconds(86_400)}:$end" in calls)
        assertTrue("cash:2026-09-24..2026-09-24:$end" in calls)
        // Room 101 reads OCCUPIED today, but the room checks need a history the room statuses do not keep.
        assertEquals(listOf("OVERDUE_CHECKOUT" to "101"), audit.items.map { it.kind to it.roomCode })
        assertEquals(6, audit.summary.size)

        val invoices = ReportingEinvoices { _, _, _, _ -> InvoiceFacts(emptyList(), emptyList()) }
        val today =
            ReadNightAuditService(work, access, runner, bookings, property, { _, _, _ -> emptySet() }, tasks(), finance, invoices)
                .execute(NightAuditQuery("hotel-a"))
        assertEquals(now, today.asOf)
    }

    @Test fun `a foreign accommodation is refused before any fact is read`() {
        val failure =
            assertThrows(ReportingOperationException::class.java) {
                ReadDashboardService(
                    work,
                    access,
                    runner,
                    bookings,
                    property,
                    tasks(),
                    finance,
                    inventory,
                ).execute(DashboardQuery("hotel-b"))
            }
        assertEquals(ReportingOperationFailureKind.FORBIDDEN, failure.kind)
        assertTrue(calls.isEmpty())
    }

    private val hanoi = ZoneId.of("Asia/Ho_Chi_Minh")
    private var arrivalFacts = emptyList<StayArrivalFact>()

    private val arrivals =
        ReportingStayArrivals { _, from, until ->
            calls += "arrivals:${hanoiText(from)}..${hanoiText(until)}"
            arrivalFacts
        }

    /** An instant as the hotel's date and time, so a call reads like the page's range. */
    private fun hanoiText(instant: Instant) = instant.atZone(hanoi).toLocalDateTime().toString()

    private fun hanoiAt(
        date: String,
        hour: Int,
        minute: Int = 0,
    ) = LocalDate
        .parse(date)
        .atTime(hour, minute)
        .atZone(hanoi)
        .toInstant()

    /** The first and last minute of whole hotel dates, as the page asks for them. */
    private fun dates(
        from: String,
        to: String = hanoiToday.toString(),
    ) = AnalyticsQuery("hotel-a", hanoiAt(from, 0), hanoiAt(to, 23, 59))

    private val stayGuests =
        ReportingStayGuests { _, stays ->
            calls += "stay-guests:${stays.map { it.stayId }.sorted()}"
            stays.map { StayGuestFact(it.stayId, "ADULT", "female", 1990, "VN") }
        }

    private fun stay(
        id: String,
        status: String = "CHECKED_OUT",
    ) = StayArrivalFact(
        id,
        false,
        status,
        "DIRECT",
        LocalDate
            .parse("2026-09-01")
            .atTime(10, 0)
            .atZone(hanoi)
            .toInstant(),
        LocalDate
            .parse("2026-09-05")
            .atTime(14, 0)
            .atZone(hanoi)
            .toInstant(),
        2,
    )

    private val externalAccess =
        ReportingAccess(
            { ReportingActor("STAFF", "st-1", "hotel-a") },
            { _, accommodationId, permission -> permissions += "$accommodationId:$permission" },
            { ReportingAccommodation(it, hanoi, native = false) },
            Clock.fixed(now, ZoneOffset.UTC),
        )

    private val guestAnalytics = ReadGuestAnalyticsService(work, access, arrivals, stayGuests)
    private val cashAnalytics = ReadCashAnalyticsService(work, access, finance)
    private val demandAnalytics = ReadDemandAnalyticsService(work, access, runner, arrivals, bookings, property)

    @Test fun `guest analytics read the period and the one before it and the guests of stays that happened only`() {
        arrivalFacts = (1..20).map { stay("s$it") } + stay("cancelled", "CANCELLED")
        val result = guestAnalytics.execute(dates("2026-06-29"))
        assertEquals(listOf("hotel-a:reporting.analytics.read"), permissions)
        assertEquals(hanoiAt("2026-06-29", 0), result.period.from)
        assertEquals(hanoiAt("2026-09-26", 23, 59), result.period.to)
        assertEquals(hanoiAt("2026-03-31", 0), result.period.previousFrom)
        assertEquals(hanoiAt("2026-06-28", 23, 59), result.period.previousTo)
        assertEquals(
            listOf("arrivals:2026-06-29T00:00..2026-09-27T00:00", "arrivals:2026-03-31T00:00..2026-06-29T00:00"),
            calls.filter { it.startsWith("arrivals") },
        )
        assertTrue(calls.filter { it.startsWith("stay-guests") }.none { "cancelled" in it })
        assertTrue(result.enough)
        assertEquals(21, result.bookings)
        assertEquals(listOf("VN"), result.nationalities.map { it.key })
    }

    @Test fun `the hours picked decide which arrivals are read`() {
        arrivalFacts = (1..20).map { stay("s$it") }
        guestAnalytics.execute(AnalyticsQuery("hotel-a", hanoiAt("2026-09-25", 14, 30), hanoiAt("2026-09-26", 1, 0)))
        // A span of 10 hours and 31 minutes, compared with the same length ending where it starts.
        assertEquals(
            listOf("arrivals:2026-09-25T14:30..2026-09-26T01:01", "arrivals:2026-09-25T03:59..2026-09-25T14:30"),
            calls.filter { it.startsWith("arrivals") },
        )
    }

    @Test fun `a period with too few bookings keeps its figures, reads no previous period and gets no notices`() {
        arrivalFacts = (1..19).map { stay("s$it") }
        val result = guestAnalytics.execute(dates("2026-08-28"))
        assertEquals(false, result.enough)
        assertEquals(listOf("VN"), result.nationalities.map { it.key })
        assertTrue(result.notices.isEmpty())
        assertEquals(listOf("arrivals:2026-08-28T00:00..2026-09-27T00:00"), calls.filter { it.startsWith("arrivals") })

        calls.clear()
        val demand = demandAnalytics.execute(dates("2026-08-28"))
        assertEquals(false, demand.enough)
        assertTrue(demand.notices.isEmpty())
        assertEquals(listOf("arrivals:2026-08-28T00:00..2026-09-27T00:00"), calls.filter { it.startsWith("arrivals") })
        assertTrue("occupancy:2026-08-28..2026-09-26" in calls)
    }

    @Test fun `demand analytics use the reports occupancy and room type nights`() {
        arrivalFacts = (1..20).map { stay("s$it") }
        val result = demandAnalytics.execute(dates("2026-08-28"))
        assertTrue(result.enough)
        assertTrue("occupancy:2026-08-28..2026-09-26" in calls)
        assertEquals(listOf("Deluxe"), result.roomTypes.map { it.label })
        // Two months are touched; September's Saturdays offered 2 + 2 + 2 + 1 rooms and sold the one on the last.
        assertEquals(listOf("2026-08", "2026-09"), result.heatmap.map { it.month })
        assertEquals(14, result.heatmap.last().cells[DayOfWeek.SATURDAY.ordinal])
    }

    @Test fun `demand analytics ignore the hours and read whole hotel dates`() {
        arrivalFacts = (1..20).map { stay("s$it") }
        val result =
            demandAnalytics.execute(AnalyticsQuery("hotel-a", hanoiAt("2026-09-10", 15, 20), hanoiAt("2026-09-12", 9, 5)))
        assertEquals(hanoiAt("2026-09-10", 0), result.period.from)
        assertEquals(hanoiAt("2026-09-12", 23, 59), result.period.to)
        assertEquals(
            listOf("arrivals:2026-09-10T00:00..2026-09-13T00:00"),
            calls.filter { it.startsWith("arrivals") },
        )
        assertTrue("occupancy:2026-09-10..2026-09-12" in calls)
    }

    @Test fun `cash analytics read the book of both periods by entry time and the open debts`() {
        cashHourFacts = listOf(CashHourFact(hanoiAt("2026-09-20", 10), "IN", "ROOM_PAYMENT", "CASH", 2_000_000, 25))
        val result = cashAnalytics.execute(dates("2026-03-31"))
        assertEquals(
            listOf("cash-hours:2026-03-31T00:00..2026-09-27T00:00", "cash-hours:2025-10-02T00:00..2026-03-31T00:00"),
            calls,
        )
        assertEquals(2_000_000, result.income)
        assertEquals("WEEK", result.unit)
        assertEquals(listOf("CASH_RECEIVABLE_OPEN"), result.notices.map { it.code })
    }

    @Test fun `cash analytics of a single day are drawn by the hour`() {
        cashHourFacts = listOf(CashHourFact(hanoiAt("2026-09-26", 1), "IN", "ROOM_PAYMENT", "CASH", 300_000, 25))
        val result = cashAnalytics.execute(dates("2026-09-26"))
        assertEquals("HOUR", result.unit)
        assertEquals(24, result.buckets.size)
        assertEquals(300_000, result.buckets[1].income)
    }

    @Test fun `a hotel on an external PMS has no cash analytics but still has guest analytics`() {
        val refused =
            assertThrows(ReportingOperationException::class.java) {
                ReadCashAnalyticsService(work, externalAccess, finance).execute(dates("2026-09-01"))
            }
        assertEquals(ReportingOperationFailureKind.CONFLICT, refused.kind)
        assertEquals("REPORTING_PMS_MODE_EXTERNAL", refused.code)
        assertTrue(calls.isEmpty())

        arrivalFacts = (1..20).map { stay("s$it") }
        assertTrue(ReadGuestAnalyticsService(work, externalAccess, arrivals, stayGuests).execute(dates("2026-09-01")).enough)
    }

    @Test fun `analytics are refused before any fact is read and a bad range names its rule`() {
        denied = true
        listOf<(AnalyticsQuery) -> Any>(guestAnalytics::execute, cashAnalytics::execute, demandAnalytics::execute).forEach { read ->
            val failure = assertThrows(ReportingOperationException::class.java) { read(dates("2026-09-01")) }
            assertEquals(ReportingOperationFailureKind.FORBIDDEN, failure.kind)
        }
        assertTrue(calls.isEmpty())

        denied = false
        listOf<(AnalyticsQuery) -> Any>(guestAnalytics::execute, cashAnalytics::execute, demandAnalytics::execute).forEach { read ->
            fun refused(query: AnalyticsQuery) = assertThrows(ReportingOperationException::class.java) { read(query) }
            assertEquals("REPORTING_INVALID_INPUT", refused(AnalyticsQuery("hotel-a")).code)
            assertEquals(mapOf("field" to "from"), refused(AnalyticsQuery("hotel-a")).params)
            assertEquals(
                "REPORTING_ANALYTICS_RANGE_ORDER",
                refused(AnalyticsQuery("hotel-a", hanoiAt("2026-09-02", 10), hanoiAt("2026-09-01", 10))).code,
            )
            assertEquals("REPORTING_ANALYTICS_RANGE_FUTURE", refused(dates("2026-09-01", "2026-09-27")).code)
            val tooLong = refused(dates("2025-09-01"))
            assertEquals("REPORTING_ANALYTICS_RANGE_TOO_LONG", tooLong.code)
            assertEquals(ReportingOperationFailureKind.INVALID_INPUT, tooLong.kind)
            assertEquals(mapOf("field" to "to", "maxDays" to 366L), tooLong.params)
        }
        assertTrue(calls.isEmpty())
    }
}
