package com.diid.stayflow.reporting

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64

@SpringBootTest
@AutoConfigureMockMvc
@Import(ReportingPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class ReportingPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val openFolio: OpenFolioUseCase,
        private val replaceRooms: ReplaceRoomChargesUseCase,
        private val closeFolio: CloseFolioUseCase,
        private val cancelFolio: CancelFolioUseCase,
        private val transactions: PlatformTransactionManager,
        private val occupancyFacts: ReadOccupancyFactsUseCase,
        private val bookingFacts: ReadBookingFactsUseCase,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(4)
                }
                registry.add("guest.identity-hash-key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(5)
                }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("einvoice.data-protection.key-id") { "test-1" }
                registry.add("einvoice.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 9 }) }
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private const val TODAY = "2026-09-25"
            private const val XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun reportingTestClock() = TestClock()
        }

        private var analyticsSerial = 0
        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var viewer: String
        private val base = "/api/reporting/accommodations/hotel-a"

        /**
         * hotel-a: Deluxe 102 held booking bk-out (AGODA, 3 nights 2026-09-22 → 25, 1 000 000 room, 100 000 discount,
         * 2 Cola served on the folio, paid and closed today); Standard 101 holds bk-in (2 nights 24 → 26, 600 000,
         * folio open) while the room still reads READY. A closed cash shift, a receipt of 10 Cola, an AR debt and a
         * manually issued e-invoice at 10% VAT (hotel-a enables `tax.vat`) complete the day. 103 is out of order since 03:00
         * today. hotel-b has its own debt only.
         */
        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute(
                "TRUNCATE reservation_stay_history, accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, " +
                    "reservations, rooms, floors, room_statuses CASCADE",
            )
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                        "updated_at) values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
            }
            for ((id, ownerId) in listOf("hotel-a" to "owner-a", "hotel-b" to "owner-b")) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','StayFlow',now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                )
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F1','Floor 1',now(),now())",
                    "floor-$id",
                    id,
                )
                for (status in listOf("READY", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$status-$id",
                        id,
                        status,
                        status,
                    )
                }
                for ((type, name) in listOf("std" to "Standard", "dlx" to "Deluxe")) {
                    jdbc.update(
                        "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                            "created_at,updated_at) values (?,?,?,?,1,0,2,1,now(),now())",
                        "$type-$id",
                        id,
                        type.uppercase(),
                        name,
                    )
                }
            }
            // These cash-shift scenarios explicitly configure DAILY; unconfigured hotels now use OFF.
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('cash-daily',?,'finance.cash_shift_mode',cast(? as jsonb),now(),now())",
                "hotel-a",
                """{"mode":"DAILY","businessDayClosesAt":"06:00"}""",
            )
            room("r101", "101", "std", "READY")
            room("r102", "102", "dlx", "READY")
            room("r103", "103", "std", "MAINTENANCE")
            room("r104", "104", "std", "READY", active = false)
            room("r201", "201", "std", "READY", scope = "hotel-b")
            // 103 has been out of order since 03:00 today, Hà Nội time (B57).
            jdbc.update(
                "insert into room_out_of_order_periods(id,accommodation_id,room_id,started_at) values ('ooo-r103','hotel-a','r103',?)",
                Timestamp.from(Instant.parse("2026-09-24T20:00:00Z")),
            )
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-an", "hotel-a", "G-AN", "Nguyễn Văn An", "0901000001", "AGODA")
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-binh", "hotel-a", "G-BINH", "Trần Bình")
            booking("bk-out", "BK26-0001", "AGODA", "guest-an", "2026-09-22T07:00:00Z", "2026-09-25T05:00:00Z", "r102", "dlx", 1_000_000)
            booking("bk-in", "BK26-0002", "DIRECT", "guest-binh", "2026-09-24T07:00:00Z", "2026-09-26T05:00:00Z", "r101", "std", 600_000)
            staff("viewer", listOf("reporting.report.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            viewer = login("STAFF", "viewer@example.test", "hotel-a")

            for (id in listOf("bk-out", "bk-in")) openFolio.execute(OpenFolioCommand("hotel-a", id))
            replaceRooms.execute(
                ReplaceRoomChargesCommand(
                    "hotel-a",
                    "bk-out",
                    listOf(RoomChargeLine("res-bk-out", "Room 102", 1_000_000)),
                    DiscountChargeLine("Voucher", 100_000),
                ),
            )
            replaceRooms.execute(
                ReplaceRoomChargesCommand("hotel-a", "bk-in", listOf(RoomChargeLine("res-bk-in", "Room 101", 600_000)), null),
            )

            val inventory = "/api/inventory/accommodations/hotel-a"
            val cola =
                call(
                    post("$inventory/items"),
                    owner,
                    mapOf("name" to "Cola", "type" to "GOODS", "group" to "FNB", "unit" to "lon", "price" to 20_000, "lowThreshold" to 10),
                    201,
                )["id"].asText()
            val receipt =
                call(
                    post("$inventory/documents"),
                    owner,
                    mapOf(
                        "type" to "IN",
                        "payment" to mapOf("mode" to "PAID", "method" to "BANK_TRANSFER"),
                        "lines" to listOf(mapOf("itemId" to cola, "qty" to 10, "unitCost" to 8_000)),
                    ),
                    201,
                )
            call(post("$inventory/documents/${receipt["id"].asText()}/post"), owner)
            call(
                post("$inventory/service-orders").header("Idempotency-Key", "order-out"),
                owner,
                mapOf("type" to "FNB", "bookingId" to "bk-out", "serveNow" to true, "items" to listOf(mapOf("itemId" to cola, "qty" to 2))),
                201,
            )
            call(
                post("/api/billing/accommodations/hotel-a/bookings/bk-out/payments").header("Idempotency-Key", "pay-out"),
                owner,
                mapOf("amount" to 940_000, "method" to "CARD"),
                201,
            )
            checkOut("bk-out", "r102", "2026-09-25T02:00:00Z")
            closeFolio.execute(CloseFolioCommand("hotel-a", "bk-out"))

            val finance = "/api/finance/accommodations/hotel-a"
            val shift = call(post("$finance/cash-shifts"), owner, mapOf("openingCash" to 200_000), 201)["id"].asText()
            call(post("$finance/cash-shifts/$shift/close"), owner, mapOf("closeMethod" to "QUICK_SYSTEM"))
            call(post("$finance/debts"), owner, mapOf("kind" to "AR", "partyName" to "Công ty Du lịch A", "total" to 300_000), 201)
            call(
                post("/api/finance/accommodations/hotel-b/debts"),
                otherOwner,
                mapOf(
                    "kind" to "AR",
                    "partyName" to "Khách B",
                    "total" to 50_000,
                ),
                201,
            )

            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('policy-tax.vat','hotel-a','tax.vat',cast(? as jsonb),now(),now())",
                "{\"enabled\":true,\"percent\":10}",
            )
            val invoices = "/api/einvoice/accommodations/hotel-a/invoices"
            val invoice =
                call(
                    post(invoices),
                    owner,
                    mapOf(
                        "buyerName" to "Công ty B",
                        "vatPercent" to 10,
                        "lines" to listOf(mapOf("description" to "Hội nghị", "quantity" to 1, "unitPrice" to 1_000_000)),
                    ),
                    201,
                )["id"].asText()
            call(post("$invoices/$invoice/manual-issued"), owner, mapOf("serial" to "1C26TYY", "invoiceNo" to "0000007"))
        }

        @Test fun `reporting requires authentication its permissions and the caller's accommodation`() {
            call(get("$base/reports"), null, expected = 401)
            assertEquals(12, call(get("$base/reports"), viewer).size())
            call(get("$base/reports/debts"), viewer)
            for (path in listOf("dashboard", "night-audit", "reports/debts/export")) {
                assertEquals("REPORTING_FORBIDDEN", call(get("$base/$path"), viewer, expected = 403)["code"].asText())
            }
            // A foreign accommodation never answers with its data.
            val foreign = call(get("$base/reports/debts"), otherOwner, expected = 404)
            assertEquals("REPORTING_NOT_FOUND", foreign["code"].asText())
            call(get("/api/reporting/accommodations/hotel-b/reports/debts"), viewer, expected = 404)
            val own = call(get("/api/reporting/accommodations/hotel-b/reports/debts"), otherOwner)
            assertEquals(listOf("Khách B"), own["rows"].map { it["party"].asText() })
            assertEquals(listOf("Công ty Du lịch A"), call(get("$base/reports/debts"), owner)["rows"].map { it["party"].asText() })
            assertEquals(
                0,
                call(
                    get("/api/reporting/accommodations/hotel-b/reports/revenue-daily?from=$TODAY&to=$TODAY"),
                    otherOwner,
                )["totals"]["revenue"].asLong(),
            )
        }

        @Test fun `invalid keys dates and ranges are rejected with the reporting codes`() {
            assertEquals("REPORTING_NOT_FOUND", call(get("$base/reports/payroll"), owner, expected = 404)["code"].asText())
            val reversed = call(get("$base/reports/tax?from=2026-09-25&to=2026-09-24"), owner, expected = 400)
            assertEquals("to", reversed["params"]["field"].asText())
            call(get("$base/reports/tax?from=2025-01-01&to=2026-01-01"), owner)
            assertEquals(
                "to",
                call(get("$base/reports/tax?from=2025-01-01&to=2026-01-02"), owner, expected = 400)["params"]["field"].asText(),
            )
            val malformed = call(get("$base/reports/tax?from=25-09-2026"), owner, expected = 400)
            assertEquals("REPORTING_INVALID_INPUT", malformed["code"].asText())
            assertEquals("from", malformed["params"]["field"].asText())
        }

        @Test fun `revenue reports show a folio adjustment and the VAT in their own columns`() {
            // The stays were posted before tax.vat; the adjustment carries its 10%.
            val folio = "/api/billing/accommodations/hotel-a/bookings/bk-in"
            call(post("$folio/folio/adjustments"), owner, mapOf("amount" to -150_000, "reason" to "Goodwill"), 201)
            call(
                post("$folio/payments").header("Idempotency-Key", "pay-in"),
                owner,
                mapOf("amount" to 435_000, "method" to "CARD"),
                201,
            )
            closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in"))
            val daily = call(get("$base/reports/revenue-daily?from=$TODAY&to=$TODAY"), owner)
            assertEquals("Điều chỉnh", daily["columns"].single { it["key"].asText() == "adjustment" }["label"].asText())
            assertEquals(
                listOf("discount", "adjustment", "fees", "revenue", "vat"),
                daily["columns"].map { it["key"].asText() }.takeLast(5),
            )
            // Today holds bk-in's second night, bk-out's Cola and the adjustment, all posted today (B38).
            val row = daily["rows"].single()
            assertEquals(
                listOf(2L, 300_000L, 40_000L, 0L, 0L, -150_000L, 190_000L),
                listOf("bookings", "room", "service", "surcharge", "discount", "adjustment", "revenue").map { row[it].asLong() },
            )
            assertEquals(-150_000, daily["totals"]["adjustment"].asLong())
            assertEquals(-15_000, row["vat"].asLong())
            assertEquals("VAT trên doanh thu", daily["columns"].single { it["key"].asText() == "vat" }["label"].asText())
        }

        @Test fun `revenue reports recognize room revenue per stay night and other lines on their posting date`() {
            val daily = call(get("$base/reports/revenue-daily?from=2026-09-24&to=$TODAY"), owner)
            assertEquals("Doanh thu theo ngày", daily["title"].asText())
            assertEquals(listOf("2026-09-24", TODAY), daily["rows"].map { it["period"].asText() })
            val columns = listOf("bookings", "room", "service", "surcharge", "discount", "adjustment", "revenue")
            // 24 Sep: bk-out's last night (333 334 of 1 000 000, with its share of the discount) and bk-in's first.
            assertEquals(listOf(2L, 633_334L, 0L, 0L, 33_333L, 0L, 600_001L), columns.map { daily["rows"][0][it].asLong() })
            // Today: bk-in's second night and the Cola served to bk-out, open folio or not.
            assertEquals(listOf(2L, 300_000L, 40_000L, 0L, 0L, 0L, 340_000L), columns.map { daily["rows"][1][it].asLong() })
            assertEquals(2, daily["totals"]["bookings"].asLong())
            assertEquals(940_001, daily["totals"]["revenue"].asLong())
            // Over the month every booking adds up to its folio: 900 000 + 40 000 for bk-out, 600 000 for bk-in.
            assertEquals(
                1_540_000,
                call(get("$base/reports/revenue-monthly?from=2026-09-01&to=2026-09-30"), owner)["rows"][0]["revenue"].asLong(),
            )

            // By source and by guest, today's revenue is the daily report's: bk-in's night and bk-out's Cola.
            val sources = call(get("$base/reports/by-source?from=$TODAY&to=$TODAY"), owner)
            assertEquals(
                listOf("DIRECT" to 300_000L, "AGODA" to 40_000L),
                sources["rows"].map { it["source"].asText() to it["revenue"].asLong() },
            )
            assertEquals(daily["rows"][1]["revenue"].asLong(), sources["totals"]["revenue"].asLong())
            assertEquals(listOf("source", "bookings", "revenue", "vat"), sources["columns"].map { it["key"].asText() })

            val guests = call(get("$base/reports/guests?from=$TODAY&to=$TODAY"), owner)["rows"]
            assertEquals(
                listOf("Trần Bình" to 300_000L, "Nguyễn Văn An" to 40_000L),
                guests.map {
                    it["guest"].asText() to
                        it["revenue"].asLong()
                },
            )
            assertEquals("0901000001", guests[1]["phone"].asText())
            assertEquals(1, guests[1]["stays"].asLong())
            assertEquals(3, guests[1]["nights"].asLong())
        }

        @Test fun `occupancy splits room totals evenly per business night with the remainder on the last`() {
            val report = call(get("$base/reports/occupancy?from=2026-09-22&to=$TODAY"), owner)
            // Three active rooms (the inactive one not) every date; 103 is out of order tonight (B57).
            assertEquals(listOf(3L, 3L, 3L, 2L), report["rows"].map { it["available"].asLong() })
            assertEquals(listOf(1L, 1L, 2L, 1L), report["rows"].map { it["sold"].asLong() })
            assertEquals(listOf("33.3", "33.3", "66.7", "50.0"), report["rows"].map { it["occupancy"].decimalValue().toPlainString() })
            // 1 000 000 over 3 nights is 333 333, 333 333 and 333 334; bk-in adds 300 000 on 24 and 25.
            assertEquals(listOf(333_333L, 333_333L, 316_667L, 300_000L), report["rows"].map { it["adr"].asLong() })
            assertEquals(listOf(111_111L, 111_111L, 211_111L, 150_000L), report["rows"].map { it["revpar"].asLong() })
            val totals = report["totals"]
            assertEquals(5, totals["sold"].asLong())
            assertEquals(11, totals["available"].asLong())
            assertEquals("45.5", totals["occupancy"].decimalValue().toPlainString())
            assertEquals(320_000, totals["adr"].asLong())
            assertEquals(145_455, totals["revpar"].asLong())

            val types = call(get("$base/reports/by-room-type?from=2026-09-22&to=$TODAY"), owner)["rows"]
            assertEquals(
                listOf(Triple("Deluxe", 3L, 1_000_000L), Triple("Standard", 2L, 600_000L)),
                types.map { Triple(it["roomType"].asText(), it["nights"].asLong(), it["revenue"].asLong()) },
            )
        }

        @Test fun `fees are revenue of their posting date in their own column and day use stays out of rooms sold`() {
            // Cancelled today with a 200 000 fee, waived tomorrow: the booking never stayed (B72).
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,confirmed_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values ('bk-cancel','hotel-a','BK26-0003','guest-binh','DIRECT','CONFIRMED',?,?,?,'OWNER','owner-a',now(),now())",
                Timestamp.from(Instant.parse("2026-09-27T07:00:00Z")),
                Timestamp.from(Instant.parse("2026-09-28T05:00:00Z")),
                Timestamp.from(START),
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,code,room_id,room_type_id,rate_plan,base_amount," +
                    "room_total,status,starts_at,expires_at,created_at,updated_at) " +
                    "values ('BOOKING','res-bk-cancel','hotel-a','bk-cancel','BK260003','r102','dlx-hotel-a','DAY',200000,200000," +
                    "'PENDING',?,?,now(),now())",
                Timestamp.from(Instant.parse("2026-09-27T07:00:00Z")),
                Timestamp.from(Instant.parse("2026-09-28T05:00:00Z")),
            )
            openFolio.execute(OpenFolioCommand("hotel-a", "bk-cancel"))
            com.diid.stayflow.booking.BookedRoomFixtures
                .link(jdbc, "hotel-a", "bk-cancel", "res-bk-cancel")
            jdbc.update("update bookings set status='CANCELLED', cancelled_at=? where id='bk-cancel'", Timestamp.from(START))
            // Bookings cancelled before the kept-money rule still carry a typed fee and, later, its waiver.
            legacyFolioLine("legacy-fee", "CANCELLATION_FEE", 200_000, "CANCELLATION", "bk-cancel")
            cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", true, "Phí hủy phòng"))
            // A three-hour day use of 102 today, after bk-out left it (B75).
            booking("bk-hour", "BK26-0004", "DIRECT", "guest-binh", "2026-09-25T03:00:00Z", "2026-09-25T06:00:00Z", "r102", "dlx", 150_000)
            jdbc.update("update reservations set rate_plan='HOUR' where id='res-bk-hour'")
            checkOut("bk-hour", "r102", "2026-09-25T06:00:00Z")

            val columns = listOf("bookings", "room", "service", "surcharge", "discount", "adjustment", "fees", "revenue")
            val today = call(get("$base/reports/revenue-daily?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals(listOf(4L, 450_000L, 40_000L, 0L, 0L, 0L, 200_000L, 690_000L), columns.map { today[it].asLong() })
            assertEquals("Phí hủy/không đến (sau miễn)", call(get("$base/reports/revenue-monthly"), owner)["columns"][7]["label"].asText())

            val occupancy = call(get("$base/reports/occupancy?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals(
                listOf(1L, 300_000L, 1L, 300_000L, 150_000L, 450_000L),
                listOf("sold", "adr", "dayUse", "overnightRevenue", "dayUseRevenue", "roomRevenue").map { occupancy[it].asLong() },
            )
            assertEquals(today["room"].asLong(), occupancy["roomRevenue"].asLong())
            // The day use is no night of Deluxe, but its room revenue is.
            assertEquals(
                listOf(Triple("Standard", 1L, 300_000L), Triple("Deluxe", 0L, 150_000L)),
                call(get("$base/reports/by-room-type?from=$TODAY&to=$TODAY"), owner)["rows"].map {
                    Triple(it["roomType"].asText(), it["nights"].asLong(), it["revenue"].asLong())
                },
            )
            val kpi = call(get("$base/dashboard?date=$TODAY"), owner)["kpi"]
            assertEquals(listOf(1L, 150_000L), listOf(kpi["dayUse"].asLong(), kpi["dayUseRevenue"].asLong()))
            val figures = call(get("$base/night-audit"), owner)["figures"]
            assertEquals(
                listOf(200_000L, 690_000L, 1L, 300_000L, 150_000L),
                listOf("fees", "revenue", "dayUse", "overnightRevenue", "dayUseRevenue").map { figures[it].asLong() },
            )

            clock.now = START.plusSeconds(86_400)
            owner = login("OWNER", "owner-a@example.test", null)
            legacyFolioLine("legacy-waiver", "ADJUSTMENT", -200_000, "FEE_WAIVER", "legacy-waiver")
            val range = "from=$TODAY&to=2026-09-26"
            val daily = call(get("$base/reports/revenue-daily?$range"), owner)
            // The waiver reverses the fee in the same column on the date it was written.
            assertEquals(listOf(200_000L, -200_000L), daily["rows"].map { it["fees"].asLong() })
            assertEquals(listOf(4L, 0L, 490_000L), listOf("bookings", "fees", "revenue").map { daily["totals"][it].asLong() })
            val sources = call(get("$base/reports/by-source?$range"), owner)
            assertEquals(
                listOf(Triple("DIRECT", 3L, 450_000L), Triple("AGODA", 1L, 40_000L)),
                sources["rows"].map { Triple(it["source"].asText(), it["bookings"].asLong(), it["revenue"].asLong()) },
            )
            assertEquals(daily["totals"]["bookings"].asLong(), sources["totals"]["bookings"].asLong())
            // Trần Bình stayed twice (bk-in, bk-hour); the cancelled booking adds its net fee, no stay.
            val binh = call(get("$base/reports/guests?$range"), owner)["rows"].single { it["guest"].asText() == "Trần Bình" }
            assertEquals(listOf(2L, 450_000L), listOf(binh["stays"].asLong(), binh["revenue"].asLong()))
        }

        @Test fun `service inventory cash shift debt voucher and tax reports read their owning contexts`() {
            val services = call(get("$base/reports/services?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals(
                listOf("Cola", "2", "40000"),
                listOf(services["item"].asText(), services["qty"].asText(), services["revenue"].asText()),
            )

            val stock = call(get("$base/reports/inventory?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals(
                listOf(8L, 10L, 2L, 64_000L),
                listOf("stock", "received", "issued", "value").map { stock[it].asLong() },
            )

            val shift = call(get("$base/reports/cash-shifts?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals("OWNER", shift["openedBy"].asText())
            assertEquals(listOf(200_000L, 200_000L, 0L), listOf("expectedCash", "countedCash", "variance").map { shift[it].asLong() })

            assertEquals(300_000, call(get("$base/reports/debts"), owner)["totals"]["remaining"].asLong())
            assertEquals(0, call(get("$base/reports/vouchers"), owner)["rows"].size())

            val tax = call(get("$base/reports/tax?from=$TODAY&to=$TODAY"), owner)
            val row = tax["rows"].single()
            assertEquals("0000007", row["invoiceNo"].asText())
            assertEquals(
                listOf(1_000_000L, 10L, 100_000L, 1_100_000L),
                listOf("baseAmount", "vatPercent", "vatAmount", "total").map {
                    row[it].asLong()
                },
            )
            assertTrue(!tax["totals"].has("vatPercent"))
        }

        @Test fun `low stock report and workbook match the dashboard without widening read or export access`() {
            val path = "$base/reports/inventory?from=$TODAY&to=$TODAY&lowStock=true"
            val report = call(get(path), owner)
            assertEquals(listOf("Cola"), report["rows"].map { it["item"].asText() })
            assertEquals(8L, report["rows"].single()["stock"].asLong())
            val count = call(get("$base/dashboard?date=$TODAY"), owner)["exceptions"].single { it["key"].asText() == "STOCK_LOW" }
            assertEquals(count["count"].asInt(), report["rows"].size())
            assertEquals(report, call(get(path), viewer))
            call(get("$base/reports/inventory/export?from=$TODAY&to=$TODAY&lowStock=true"), viewer, expected = 403)
            call(get(path), otherOwner, expected = 404)
            call(get("$base/reports/debts?lowStock=true"), owner, expected = 400)
            val response = raw(get("$base/reports/inventory/export?from=$TODAY&to=$TODAY&lowStock=true"), owner)
            assertEquals(200, response.status)
            XSSFWorkbook(response.contentAsByteArray.inputStream()).use { workbook ->
                val sheet = workbook.getSheetAt(0)
                assertEquals("Cola", sheet.getRow(4).getCell(0).stringCellValue)
                assertEquals(8.0, sheet.getRow(4).getCell(1).numericCellValue)
                assertEquals(5, sheet.lastRowNum)
            }
        }

        @Test fun `the export is a workbook with title range header rows and a total row`() {
            val response = raw(get("$base/reports/revenue-daily/export?from=2026-09-24&to=$TODAY"), owner)
            assertEquals(200, response.status)
            assertEquals(XLSX, response.contentType)
            assertTrue(response.getHeader("Content-Disposition")!!.contains("revenue-daily_2026-09-24_2026-09-25.xlsx"))
            XSSFWorkbook(response.contentAsByteArray.inputStream()).use { workbook ->
                val sheet = workbook.getSheetAt(0)
                assertEquals("Doanh thu theo ngày", sheet.getRow(0).getCell(0).stringCellValue)
                assertTrue(
                    sheet
                        .getRow(1)
                        .getCell(0)
                        .stringCellValue
                        .contains("2026-09-24"),
                )
                assertEquals("Kỳ", sheet.getRow(3).getCell(0).stringCellValue)
                assertEquals("Điều chỉnh", sheet.getRow(3).getCell(6).stringCellValue)
                assertEquals("Phí hủy/không đến (sau miễn)", sheet.getRow(3).getCell(7).stringCellValue)
                assertEquals("Doanh thu", sheet.getRow(3).getCell(8).stringCellValue)
                val today = sheet.getRow(5)
                assertEquals(TODAY, today.getCell(0).stringCellValue)
                assertEquals(CellType.NUMERIC, today.getCell(8).cellType)
                assertEquals(340_000.0, today.getCell(8).numericCellValue)
                assertEquals("#,##0", today.getCell(8).cellStyle.dataFormatString)
                val total = sheet.getRow(6)
                assertEquals("Tổng cộng", total.getCell(0).stringCellValue)
                assertEquals(940_001.0, total.getCell(8).numericCellValue)
            }
        }

        @Test fun `the dashboard shows seven kpi dates room counts exceptions and sources`() {
            val dashboard = call(get("$base/dashboard?date=$TODAY"), owner)
            val kpi = dashboard["kpi"]
            assertEquals("2026-09-19", kpi["from"].asText())
            assertEquals(7, kpi["days"].size())
            assertEquals(5, kpi["sold"].asLong())
            assertEquals(20, kpi["available"].asLong())
            assertEquals("25.0", kpi["occupancy"].decimalValue().toPlainString())
            assertEquals(320_000, kpi["adr"].asLong())
            assertEquals(3, dashboard["rooms"]["total"].asLong())
            assertEquals(2, dashboard["rooms"]["byStatus"]["READY"].asLong())
            assertEquals(
                mapOf("HOUSEKEEPING_OPEN" to 0L, "MAINTENANCE_OPEN" to 0L, "DEBTS_UNSETTLED" to 1L, "STOCK_LOW" to 1L),
                dashboard["exceptions"].associate { it["key"].asText() to it["count"].asLong() },
            )
            // The chart is the daily revenue report's revenue column (B38).
            assertEquals(340_000, dashboard["revenue"].last()["revenue"].asLong())
            // Sources are the by-source report over the thirty dates: both stays, each with all its revenue.
            assertEquals(
                listOf("AGODA" to 940_000L, "DIRECT" to 600_000L),
                dashboard["sources"].map { it["source"].asText() to it["revenue"].asLong() },
            )
            // Without a date the dashboard reads the accommodation's business date.
            assertEquals(TODAY, call(get("$base/dashboard"), owner)["date"].asText())
        }

        @Test fun `dashboard attention keeps eligible zero cards counts unassigned bookings and follows effective permissions`() {
            fun pendingBooking(
                id: String,
                code: String,
                checkIn: String,
            ) {
                val from = Timestamp.from(Instant.parse(checkIn))
                val to = Timestamp.from(Instant.parse("2026-09-27T05:00:00Z"))
                jdbc.update(
                    "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                        "confirmed_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                        "values (?,'hotel-a',?,'guest-binh','DIRECT','CONFIRMED',?,?,?,'OWNER','owner-a',?,?)",
                    id,
                    code,
                    from,
                    to,
                    Timestamp.from(START),
                    Timestamp.from(START),
                    Timestamp.from(START),
                )
                jdbc.update(
                    "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan," +
                        "base_amount,room_total,status,starts_at,expires_at,created_at,updated_at) " +
                        "values ('BOOKING',?,'hotel-a',?,null,'std-hotel-a','DAY',100000,100000,'PENDING',?,?,?,?)",
                    "res-$id",
                    id,
                    from,
                    to,
                    Timestamp.from(START),
                    Timestamp.from(START),
                )
            }
            pendingBooking("bk-arriving-unassigned", "BK26-0101", "2026-09-25T07:00:00Z")
            pendingBooking("bk-reserved-unassigned", "BK26-0102", "2026-09-25T02:00:00Z")

            val ownerItems =
                call(get("$base/dashboard?date=$TODAY"), owner)["attention"]["items"]
                    .associate { it["key"].asText() to it["count"].asLong() }
            assertEquals(
                listOf(
                    "ARRIVING",
                    "DEPARTING",
                    "OVERDUE",
                    "RESERVED",
                    "HOUSEKEEPING_OPEN",
                    "MAINTENANCE_OPEN",
                    "DEBTS_UNSETTLED",
                    "STOCK_LOW",
                ),
                ownerItems.keys.toList(),
            )
            assertEquals(1L, ownerItems["ARRIVING"])
            assertEquals(1L, ownerItems["RESERVED"])
            assertEquals(0L, ownerItems["DEPARTING"])
            assertEquals(0L, ownerItems["OVERDUE"])

            staff("booking-dashboard", listOf("reporting.dashboard.read", "booking.booking.read"))
            val bookingReader = login("STAFF", "booking-dashboard@example.test", "hotel-a")
            val restricted = call(get("$base/dashboard?date=$TODAY"), bookingReader)["attention"]["items"]
            assertEquals(listOf("ARRIVING", "RESERVED"), restricted.map { it["key"].asText() })
            assertEquals(listOf(1L, 1L), restricted.map { it["count"].asLong() })
        }

        @Test fun `a room put in maintenance is out of order until it leaves and only a night out counts`() {
            val room = "/api/property/accommodations/hotel-a/rooms/r103"
            // This test's virtual September clock must not predate the room's version written by database now().
            jdbc.update(
                "update rooms set created_at=?,updated_at=? where id='r103'",
                Timestamp.from(START.minusSeconds(86_400)),
                Timestamp.from(Instant.parse("2026-09-24T20:00:00Z")),
            )

            fun status(code: String) =
                call(
                    post("$room/operational-status"),
                    owner,
                    mapOf(
                        "statusId" to "$code-hotel-a",
                        "expectedUpdatedAt" to call(get(room), owner)["updatedAt"].asText(),
                        "reason" to "Scheduled maintenance and repair",
                    ),
                )

            fun available() = call(get("$base/reports/occupancy?from=$TODAY&to=$TODAY"), owner)["rows"].single()["available"].asLong()

            fun periods() =
                jdbc.queryForList(
                    "select coalesce(ended_at::text, 'open') from room_out_of_order_periods where room_id='r103' order by started_at",
                    String::class.java,
                )
            // Repaired within the day: still for sale tonight.
            status("MAINTENANCE")
            assertEquals(listOf("open"), periods())
            clock.now = START.plusSeconds(7_200)
            owner = login("OWNER", "owner-a@example.test", null)
            status("READY")
            assertEquals(1, periods().size)
            assertEquals(
                Timestamp.from(START.plusSeconds(7_200)),
                jdbc.queryForObject("select ended_at from room_out_of_order_periods where room_id='r103'", Timestamp::class.java),
            )
            assertEquals(3, available())
            // Out of order again and still at the end of the day: one room fewer tonight.
            clock.now = START.plusSeconds(10_800)
            owner = login("OWNER", "owner-a@example.test", null)
            status("MAINTENANCE")
            status("MAINTENANCE")
            assertEquals(listOf(periods()[0], "open"), periods())
            assertEquals(2, available())
        }

        @Test fun `night audit counts every exception while returning bounded details and isolating tenants`() {
            val stale = Timestamp.from(START.minusSeconds(172_800))
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                    "select 'audit-task-'||n,'hotel-a','house-keeping','Synthetic audit','broadcasted','checkout_finalized',?,? " +
                    "from generate_series(1,250) n",
                stale,
                stale,
            )
            jdbc.update(
                "insert into einvoices(id,accommodation_id,code,issue_mode,status,buyer_name,serial," +
                    "base_amount,vat_percent,vat_amount,total,created_at,updated_at) " +
                    "select 'audit-invoice-'||n,'hotel-a','EIV26-'||lpad((n+1000)::text,4,'0'),'PROVIDER_API','PROCESSING'," +
                    "'Synthetic audit','AUDIT',100,0,0,100,?,? from generate_series(1,240) n",
                stale,
                stale,
            )
            // Neither another hotel's stale work nor a recent pending invoice belongs to these counts.
            jdbc.update(
                "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                    "values ('foreign-audit-task','hotel-b','house-keeping','Synthetic audit','broadcasted','checkout_finalized',?,?)",
                stale,
                stale,
            )
            jdbc.update(
                "insert into einvoices(id,accommodation_id,code,issue_mode,status,buyer_name,serial," +
                    "base_amount,vat_percent,vat_amount,total,created_at,updated_at) " +
                    "values ('recent-audit-invoice','hotel-a','EIV26-0999','PROVIDER_API','PROCESSING'," +
                    "'Synthetic audit','AUDIT',100,0,0,100,?,?)," +
                    "('foreign-audit-invoice','hotel-b','EIV26-0999','PROVIDER_API','PROCESSING'," +
                    "'Synthetic audit','AUDIT',100,0,0,100,?,?)",
                Timestamp.from(START),
                Timestamp.from(START),
                stale,
                stale,
            )
            val audit = call(get("$base/night-audit"), owner)
            assertEquals(250, audit["summary"]["HOUSEKEEPING_OVER_24H"].asInt())
            assertEquals(240, audit["summary"]["EINVOICE_STUCK"].asInt())
            assertEquals(200, audit["items"].count { it["kind"].asText() == "HOUSEKEEPING_OVER_24H" })
            assertEquals(200, audit["items"].count { it["kind"].asText() == "EINVOICE_STUCK" })
            assertEquals(491, audit["total"].asInt()) // Existing fixture also has one room-status exception.
            assertTrue(audit["truncated"].asBoolean())
            assertEquals(401, audit["items"].size())
            val historical = call(get("$base/night-audit?date=2026-09-24"), owner)
            assertEquals(250, historical["summary"]["HOUSEKEEPING_OVER_24H"].asInt())
            assertEquals(240, historical["summary"]["EINVOICE_STUCK"].asInt())
            assertTrue(historical["truncated"].asBoolean())
        }

        @Test fun `the night audit reports a guest in a room that reads ready and changes nothing`() {
            val audit = call(get("$base/night-audit"), owner)
            assertEquals(TODAY, audit["date"].asText())
            assertEquals(1, audit["total"].asLong())
            assertFalse(audit["truncated"].asBoolean())
            val item = audit["items"].single()
            assertEquals("AVAILABLE_WITH_GUEST", item["kind"].asText())
            assertEquals("101", item["roomCode"].asText())
            assertEquals("BK26-0002", item["bookingCode"].asText())
            assertEquals(6, audit["summary"].size())
            // B38: the audit's figures are today's cells of the daily revenue and occupancy reports.
            val figures = audit["figures"]
            val revenue = call(get("$base/reports/revenue-daily?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            val occupancy = call(get("$base/reports/occupancy?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            for (key in listOf("bookings", "room", "service", "surcharge", "discount", "adjustment", "fees", "revenue", "vat")) {
                assertEquals(revenue[key].asLong(), figures[key].asLong(), key)
            }
            for (key in listOf("sold", "available", "occupancy", "adr", "revpar", "dayUse", "overnightRevenue", "dayUseRevenue")) {
                assertEquals(occupancy[key].decimalValue(), figures[key].decimalValue(), key)
            }
            assertEquals(
                listOf(1L, 2L, 300_000L, 150_000L, 340_000L),
                listOf("sold", "available", "adr", "revpar", "revenue").map { figures[it].asLong() },
            )
            assertEquals(
                "READY",
                jdbc.queryForObject(
                    "select s.code from rooms r join room_statuses s on s.id = r.room_status_id where r.id='r101'",
                    String::class.java,
                ),
            )
        }

        @Test fun `a closed day's night audit reads the stays, tasks and cash shift as of its end`() {
            // 2026-09-24 ends at 2026-09-25 00:00 in Hà Nội. 105's guest was due out at noon and left only the next morning.
            room("r105", "105", "std", "READY")
            booking("bk-late", "BK26-0003", "DIRECT", "guest-binh", "2026-09-22T07:00:00Z", "2026-09-24T05:00:00Z", "r105", "std", 400_000)
            jdbc.update(
                "update reservations set code='AUDIT105',updated_at=? where id='res-bk-late'",
                Timestamp.from(Instant.parse("2026-09-22T07:00:00Z")),
            )
            checkOut("bk-late", "r105", "2026-09-25T02:00:00Z")
            // Both rooms were made up only after the date ended or long before it.
            for ((id, done) in listOf("hk-late" to "2026-09-25T01:00:00Z", "hk-done" to "2026-09-24T10:00:00Z")) {
                val created = Timestamp.from(Instant.parse("2026-09-23T10:00:00Z"))
                jdbc.update(
                    "insert into requests(id,accommodation_id,room_id,category,content,status,origin,created_at,updated_at) " +
                        "values (?,'hotel-a','r105','house-keeping','Dọn phòng','completed','checkout_finalized',?,?)",
                    id,
                    created,
                    Timestamp.from(Instant.parse(done)),
                )
                jdbc.update(
                    "insert into request_activities(id,accommodation_id,request_id,action,details,occurred_at) " +
                        "values (?,'hotel-a',?,'complete','{}'::jsonb,?)",
                    "act-$id",
                    id,
                    Timestamp.from(Instant.parse(done)),
                )
            }
            // The 2026-09-23 shift was still open when the date ended.
            jdbc.update(
                "insert into cash_shifts(id,accommodation_id,business_date,sequence,mode_at_open,status,opening_cash,expected_cash," +
                    "counted_cash,variance,close_method,opened_by_actor_type,opened_by_actor_id,closed_by_actor_type,closed_by_actor_id," +
                    "opened_at,closed_at,created_at,updated_at) values ('shift-23','hotel-a','2026-09-23',1,'DAILY','CLOSED',0,0,0,0," +
                    "'MANUAL','OWNER','owner-a','OWNER','owner-a',?,?,now(),now())",
                Timestamp.from(Instant.parse("2026-09-23T01:00:00Z")),
                Timestamp.from(Instant.parse("2026-09-25T01:00:00Z")),
            )

            val audit = call(get("$base/night-audit?date=2026-09-24"), owner)
            assertEquals("2026-09-24", audit["date"].asText())
            assertEquals("2026-09-24T17:00:00Z", audit["asOf"].asText())
            assertEquals("$START", audit["generatedAt"].asText())
            // 101 reads READY with its guest in house now, but room statuses have no history to judge a closed day by.
            assertEquals(
                listOf(
                    Triple("HOUSEKEEPING_OVER_24H", "105", "hk-late"),
                    Triple("OVERDUE_CHECKOUT", "105", "BK26-0003"),
                    Triple("CASH_SHIFT_NOT_CLOSED", null, "shift-23"),
                ),
                audit["items"].map {
                    Triple(
                        it["kind"].asText(),
                        it.path("roomCode").textValue(),
                        it.path("referenceId").textValue() ?: it["bookingCode"].asText(),
                    )
                },
            )
            assertEquals("2026-09-24T05:00:00Z", audit["items"][1]["since"].asText())
            assertEquals("bk-late", audit["items"][1]["bookingId"].asText())
            assertEquals("BK26-0003", audit["items"][1]["bookingCode"].asText())
            assertEquals("res-bk-late", audit["items"][1]["reservationId"].asText())
            assertEquals("AUDIT105", audit["items"][1]["reservationCode"].asText())
            assertEquals(6, audit["summary"].size())
            assertEquals(1, audit["summary"]["HOUSEKEEPING_OVER_24H"].asInt())
            assertFalse(audit["truncated"].asBoolean())
            // Today is still judged now, where all of that is settled.
            val today = call(get("$base/night-audit"), owner)
            assertEquals("$START", today["asOf"].asText())
            assertEquals(listOf("AVAILABLE_WITH_GUEST"), today["items"].map { it["kind"].asText() })
        }

        @Test fun `native reservation reporting includes bookingless room VAT source guest and occupancy`() {
            nativeStay("native-a", "105", 201_000)
            val daily = call(get("$base/reports/revenue-daily?from=$TODAY&to=$TODAY"), owner)
            assertEquals(541_000L, daily["totals"]["revenue"].asLong())
            assertEquals(20_100L, daily["totals"]["vat"].asLong())
            val source =
                call(get("$base/reports/by-source?from=$TODAY&to=$TODAY"), owner)["rows"]
                    .single { it["source"].asText() == "WALKIN" }
            assertEquals(201_000L, source["revenue"].asLong())
            val guest =
                call(get("$base/reports/guests?from=$TODAY&to=$TODAY"), owner)["rows"]
                    .single { it["guest"].asText() == "Native native-a" }
            assertEquals(201_000L, guest["revenue"].asLong())
            val occupancy = call(get("$base/reports/occupancy?from=$TODAY&to=$TODAY"), owner)["rows"].single()
            assertEquals(2L, occupancy["sold"].asLong())
            val types =
                call(get("$base/reports/by-room-type?from=$TODAY&to=$TODAY"), owner)["rows"]
                    .single { it["roomType"].asText() == "Standard" }
            assertEquals(501_000L, types["revenue"].asLong())
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM bookings WHERE id = 'native-a'", Int::class.java))
            assertEquals(
                "REPORTING_NOT_FOUND",
                call(
                    get("/api/reporting/accommodations/hotel-b/reports/revenue-daily"),
                    owner,
                    expected = 404,
                )["code"].asText(),
            )
        }

        @Test fun `a mixed shared folio reports room and service by the stay that consumed them`() {
            val shared = requireNotNull(jdbc.queryForObject("SELECT id FROM folios WHERE booking_id='bk-in'", String::class.java))
            nativeStay("native-a", "105", 201_000, shared)
            nativeStay("native-b", "106", 100_000, shared)
            serviceMovement("service-native-a", shared, "native-a", 40_000, START)
            val request = "$base/reports/guests?from=$TODAY&to=$TODAY"
            val before = call(get(request), owner)
            assertEquals(241_000L, before["rows"].single { it["guest"].asText() == "Native native-a" }["revenue"].asLong())
            val sources = call(get("$base/reports/by-source?from=$TODAY&to=$TODAY"), owner)
            assertEquals(341_000L, sources["rows"].single { it["source"].asText() == "WALKIN" }["revenue"].asLong())
            assertEquals(300_000L, sources["rows"].single { it["source"].asText() == "DIRECT" }["revenue"].asLong())
            assertEquals(681_000L, sources["totals"]["revenue"].asLong())
        }

        @Test fun `native service corrections preserve posting dates and overdue audit exposes actual reservation`() {
            val folio = nativeStay("native-a", "105", 201_000)
            serviceMovement("service-native-a", folio, "native-a", 40_000, START.minusSeconds(86_400))
            jdbc.update(
                "INSERT INTO billing_service_revenue_entries(id,accommodation_id,folio_id,charge_id,amount,vat_amount," +
                    "posted_at,origin_reservation_id) VALUES ('reverse-native','hotel-a',?,'service-native-a',-10000,-1000,?,'native-a')",
                folio,
                Timestamp.from(START),
            )
            val daily = call(get("$base/reports/revenue-daily?from=2026-09-24&to=$TODAY"), owner)["rows"]
            assertEquals(40_000L, daily[0]["service"].asLong())
            assertEquals(30_000L, daily[1]["service"].asLong())
            jdbc.update("UPDATE reservations SET expires_at=? WHERE id='native-a'", Timestamp.from(START.minusSeconds(1)))
            val overdue =
                call(get("$base/night-audit"), owner)["items"].single {
                    it["kind"].asText() == "OVERDUE_CHECKOUT" && it["reservationId"].asText() == "native-a"
                }
            assertTrue(overdue["bookingId"].isNull)
            assertTrue(overdue["bookingCode"].isNull)
            assertEquals("NA000105", overdue["reservationCode"].asText())
        }

        @Test fun `booked managed early departure reports actual group departure and accepted guest nights`() {
            room("r105", "105", "std", "READY")
            booking(
                "bk-managed",
                "BK26-0015",
                "DIRECT",
                "guest-binh",
                "2026-09-24T07:00:00Z",
                "2026-09-27T05:00:00Z",
                "r105",
                "std",
                600_000,
            )
            val actual = Instant.parse("2026-09-25T02:00:00Z")
            jdbc.update(
                "UPDATE reservations SET status='CHECKED_OUT',checked_out_at=?,expires_at=?,room_total=200000," +
                    "priced_dates='[{\"date\":\"2026-09-24\",\"amount\":200000}]'::jsonb,updated_at=? WHERE id='res-bk-managed'",
                Timestamp.from(actual),
                Timestamp.from(actual),
                Timestamp.from(actual),
            )
            val fact = bookingFacts.execute(BookingFactsQuery("hotel-a", setOf("bk-managed"))).single()
            assertEquals(1, fact.nights)
            assertEquals(Instant.parse("2026-09-27T05:00:00Z"), fact.checkOutAt)
            val movement = occupancyFacts.execute(OccupancyFactsQuery("hotel-a", LocalDate.parse(TODAY), LocalDate.parse("2026-09-27")))
            assertEquals(2, movement.single { it.date.toString() == TODAY }.departures)
            assertEquals(0, movement.single { it.date.toString() == "2026-09-27" }.departures)
            val guests = call(get("$base/reports/guests?from=2026-09-24&to=$TODAY"), owner)["rows"]
            assertEquals(3L, guests.single { it["guest"].asText() == "Trần Bình" }["nights"].asLong())
        }

        @Test fun `booked managed extension moves group departure counter without rewriting commercial schedule`() {
            room("r105", "105", "std", "READY")
            booking(
                "bk-managed",
                "BK26-0015",
                "DIRECT",
                "guest-binh",
                "2026-09-25T01:00:00Z",
                "2026-09-27T05:00:00Z",
                "r105",
                "std",
                200_000,
            )
            jdbc.update(
                "UPDATE reservations SET expires_at='2026-09-29T05:00:00Z',room_total=400000," +
                    "priced_dates=CAST(? AS jsonb),updated_at=? WHERE id='res-bk-managed'",
                json.writeValueAsString((25..28).map { mapOf("date" to "2026-09-$it", "amount" to 100000) }),
                Timestamp.from(START),
            )
            val fact = bookingFacts.execute(BookingFactsQuery("hotel-a", setOf("bk-managed"))).single()
            assertEquals(4, fact.nights)
            assertEquals(Instant.parse("2026-09-27T05:00:00Z"), fact.checkOutAt)
            val movement =
                occupancyFacts.execute(
                    OccupancyFactsQuery("hotel-a", LocalDate.parse("2026-09-27"), LocalDate.parse("2026-09-29")),
                )
            assertEquals(0, movement.first().departures)
            assertEquals(1, movement.last().departures)
        }

        @Test fun `booked hourly extension without priced dates is fetched outside original commercial dates`() {
            room("r105", "105", "std", "READY")
            booking(
                "bk-hour-managed",
                "BK26-0016",
                "DIRECT",
                "guest-binh",
                "2026-09-25T01:00:00Z",
                "2026-09-25T05:00:00Z",
                "r105",
                "std",
                150_000,
            )
            jdbc.update(
                "UPDATE reservations SET rate_plan='HOUR',expires_at='2026-09-26T05:00:00Z',updated_at=? " +
                    "WHERE id='res-bk-hour-managed'",
                Timestamp.from(START),
            )
            val nextDay = OccupancyFactsQuery("hotel-a", LocalDate.parse("2026-09-26"), LocalDate.parse("2026-09-26"))
            assertEquals(2, occupancyFacts.execute(nextDay).single().departures)
            val actual = Instant.parse("2026-09-26T04:00:00Z")
            clock.now = actual
            jdbc.update(
                "UPDATE reservations SET status='CHECKED_OUT',checked_out_at=?,expires_at=?,updated_at=? " +
                    "WHERE id='res-bk-hour-managed'",
                Timestamp.from(actual),
                Timestamp.from(actual),
                Timestamp.from(actual),
            )
            assertEquals(2, occupancyFacts.execute(nextDay).single().departures)
            val fact = bookingFacts.execute(BookingFactsQuery("hotel-a", setOf("bk-hour-managed"))).single()
            assertEquals(0, fact.nights)
            assertEquals(Instant.parse("2026-09-25T05:00:00Z"), fact.checkOutAt)
        }

        @Test fun `closed audit retains original overdue room and deadline after later extension and move`() {
            nativeStay("native-history", "105", 201_000)
            room("native-moved-room", "106", "std", "READY")
            val due = Instant.parse("2026-09-25T05:00:00Z")
            jdbc.update(
                "UPDATE reservations SET expires_at=?,updated_at=? WHERE id='native-history'",
                Timestamp.from(due),
                Timestamp.from(START.plusSeconds(60)),
            )
            clock.now = Instant.parse("2026-09-26T01:00:00Z")
            owner = login("OWNER", "owner-a@example.test", null)
            val before = call(get("$base/night-audit?date=$TODAY"), owner)
            val original =
                before["items"].single {
                    it["reservationId"].asText() == "native-history" &&
                        it["kind"].asText() == "OVERDUE_CHECKOUT"
                }
            assertEquals("105", original["roomCode"].asText())
            jdbc.update(
                "UPDATE reservations SET room_id='native-moved-room',expires_at='2026-09-28T05:00:00Z',updated_at=? " +
                    "WHERE id='native-history'",
                Timestamp.from(clock.now),
            )
            val after = call(get("$base/night-audit?date=$TODAY"), owner)
            val retained =
                after["items"].single {
                    it["reservationId"].asText() == "native-history" &&
                        it["kind"].asText() == "OVERDUE_CHECKOUT"
                }
            assertEquals(original, retained)
            assertTrue(after["stayHistoryComplete"].asBoolean())
        }

        @Test fun `analytics belong to the owner and the manager on a plan with the operations insights cluster`() {
            val analytics = "$base/analytics"
            val ninety = range("2026-06-28", TODAY)
            for (kind in listOf("guests", "cash", "demand")) {
                call(get("$analytics/$kind?$ninety"), null, expected = 401)
                // A staff member holding the report permission is refused, and a grant of the analytics permission
                // itself changes nothing: it is not staff-assignable.
                assertEquals("REPORTING_FORBIDDEN", call(get("$analytics/$kind?$ninety"), viewer, expected = 403)["code"].asText())
                call(get("/api/reporting/accommodations/hotel-b/analytics/$kind?$ninety"), owner, expected = 404)
                call(get("$analytics/$kind?$ninety"), owner)
            }
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                    "values ('viewer','hotel-a','reporting.analytics.read')",
            )
            assertEquals("REPORTING_FORBIDDEN", call(get("$analytics/guests?$ninety"), viewer, expected = 403)["code"].asText())
            staff("boss", emptyList())
            jdbc.update("insert into authorization_staff_roles(staff_id,role_code,accommodation_id) values ('boss','manager','hotel-a')")
            val manager = login("STAFF", "boss@example.test", "hotel-a")
            call(get("$analytics/guests?$ninety"), manager)

            val entitlement = "plan_version_id='operational-fixture-v1' and permission_code='reporting.analytics.read'"
            jdbc.update("delete from subscription_plan_entitlements where $entitlement")
            try {
                for (kind in listOf("guests", "cash", "demand")) {
                    val refused = call(get("$analytics/$kind?$ninety"), owner, expected = 403)
                    assertEquals("SUBSCRIPTION_FEATURE_UNAVAILABLE", refused["code"].asText(), kind)
                    call(get("$analytics/$kind?$ninety"), manager, expected = 403)
                }
                call(get("$base/reports/debts"), viewer)
            } finally {
                jdbc.update(
                    "insert into subscription_plan_entitlements(plan_version_id,permission_code) " +
                        "values ('operational-fixture-v1','reporting.analytics.read')",
                )
            }
        }

        @Test fun `thin analytics keep their figures, withhold notices and an external hotel has no cash tab`() {
            val ninety = range("2026-06-28", TODAY)
            val guests = call(get("$base/analytics/guests?$ninety"), owner)
            assertFalse(guests["enough"].asBoolean())
            assertEquals(2, guests["bookings"].asInt())
            assertTrue(guests["notices"].isEmpty)
            assertEquals(setOf("DIRECT", "AGODA"), guests["sources"].map { it["key"].asText() }.toSet())
            assertEquals(hanoiAt("2026-06-28").toString(), guests["period"]["from"].asText())
            assertEquals(hanoiAt(TODAY, "23:59").toString(), guests["period"]["to"].asText())
            // The 90 days before them end the minute these start.
            assertEquals(hanoiAt("2026-03-30").toString(), guests["period"]["previousFrom"].asText())
            assertEquals(hanoiAt("2026-06-27", "23:59").toString(), guests["period"]["previousTo"].asText())
            assertFalse(call(get("$base/analytics/demand?$ninety"), owner)["enough"].asBoolean())
            val cash = call(get("$base/analytics/cash?$ninety"), owner)
            assertFalse(cash["enough"].asBoolean())
            assertTrue(cash["notices"].isEmpty)
            assertEquals("WEEK", cash["unit"].asText())

            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            try {
                val external = call(get("$base/analytics/cash?$ninety"), owner, expected = 409)
                assertEquals("REPORTING_PMS_MODE_EXTERNAL", external["code"].asText())
            } finally {
                jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel-a'")
            }
        }

        @Test fun `analytics refuse a range that is missing, backwards, in the future or longer than a year with the rule's code`() {
            for (kind in listOf("guests", "cash", "demand")) {
                val missing = call(get("$base/analytics/$kind"), owner, expected = 400)
                assertEquals("REPORTING_INVALID_INPUT", missing["code"].asText())
                assertEquals("from", missing["params"]["field"].asText())
                assertEquals("REPORTING_INVALID_INPUT", call(get("$base/analytics/$kind?days=30"), owner, expected = 400)["code"].asText())
                val order = call(get("$base/analytics/$kind?${range("2026-09-10", "2026-09-10", "10:00", "10:00")}"), owner, expected = 400)
                assertEquals("REPORTING_ANALYTICS_RANGE_ORDER", order["code"].asText())
                assertEquals("from", order["params"]["field"].asText())
                val future = call(get("$base/analytics/$kind?${range("2026-09-20", "2026-09-26")}"), owner, expected = 400)
                assertEquals("REPORTING_ANALYTICS_RANGE_FUTURE", future["code"].asText())
                assertEquals("to", future["params"]["field"].asText())
                val tooLong = call(get("$base/analytics/$kind?${range("2025-09-01", TODAY)}"), owner, expected = 400)
                assertEquals("REPORTING_ANALYTICS_RANGE_TOO_LONG", tooLong["code"].asText())
                assertEquals(366, tooLong["params"]["maxDays"].asInt())
                // A year to its last minute is fine.
                call(get("$base/analytics/$kind?${range("2025-09-25", TODAY)}"), owner)
            }
            // Later hours of today are fine: the clock reads 10:00 and the page's default range ends at 23:59.
            call(get("$base/analytics/guests?${range(TODAY, TODAY)}"), owner)
        }

        @Test fun `analytics read the guest common data booking sources cash book and open debts of the last ninety days`() {
            // 20 stays from 1 July, two nights each (US guests four), booked three days ahead, then 3 cancelled and 2 no-shows.
            for (i in 0 until 20) {
                val foreign = i % 10 < 3
                analyticsBooking(
                    "an-$i",
                    source =
                        if (i < 10) {
                            "DIRECT"
                        } else if (i < 16) {
                            "ZALO"
                        } else {
                            "AGODA"
                        },
                    status = "CHECKED_OUT",
                    day = LocalDate.of(2026, 7, 1).plusDays(i.toLong()),
                    nights = if (foreign) 4 else 2,
                    nationality = if (foreign) "US" else "VN",
                    gender = if (i % 5 == 0) "female" else "male",
                    birthYear = if (i % 2 == 0) 1990 else 1960,
                )
            }
            for (i in 0 until 5) {
                analyticsBooking(
                    "gone-$i",
                    source = "DIRECT",
                    status = if (i < 3) "CANCELLED" else "NO_SHOW",
                    day = LocalDate.of(2026, 8, 1).plusDays(i.toLong()),
                    nights = 1,
                    nationality = "FR",
                    gender = "female",
                    birthYear = 1980,
                )
            }
            for (i in 0 until 12) {
                cashLine(
                    "in-$i",
                    "IN",
                    "ROOM_PAYMENT",
                    if (i % 2 ==
                        0
                    ) {
                        "CASH"
                    } else {
                        "BANK_TRANSFER"
                    },
                    500_000,
                    hanoiAt(LocalDate.of(2026, 7, 1).plusDays(i * 5L).toString(), "10:00"),
                )
            }
            for (i in 0 until 8) {
                cashLine(
                    "out-$i",
                    "OUT",
                    if (i < 5) "SUPPLIER" else "SALARY",
                    "CASH",
                    200_000,
                    hanoiAt(LocalDate.of(2026, 7, 2).plusDays(i * 7L).toString(), "10:00"),
                )
            }

            val ninety = range("2026-06-28", TODAY)
            val guests = call(get("$base/analytics/guests?$ninety"), owner)
            assertTrue(guests["enough"].asBoolean())
            // The two seeded stays of the day are in the period too: 22 stays, 5 not used, 27 decided.
            assertEquals(27, guests["bookings"].asInt())
            val sources = guests["sources"].associate { it["key"].asText() to it["count"].asInt() }
            assertEquals(mapOf("DIRECT" to 11, "ZALO" to 6, "AGODA" to 5), sources)
            assertEquals(100, guests["sources"].sumOf { it["percent"].asInt() })
            val nationalities = guests["nationalities"].associate { it["key"].asText() to it["count"].asInt() }
            assertEquals(mapOf("VN" to 14, "US" to 6), nationalities)
            assertEquals(
                mapOf("male" to 16, "female" to 4),
                guests["genders"].associate {
                    it["key"].asText() to
                        it["count"].asInt()
                },
            )
            assertEquals(listOf("UNDER_18", "A18_29", "A30_44", "A45_59", "A60_PLUS"), guests["ageBands"].map { it["key"].asText() })
            assertEquals(listOf(0, 0, 10, 0, 10), guests["ageBands"].map { it["count"].asInt() })
            assertTrue(guests["notices"].any { it["code"].asText() == "GUEST_LONGER_STAY" && it["params"]["nationality"].asText() == "US" })

            val demand = call(get("$base/analytics/demand?$ninety"), owner)
            assertTrue(demand["enough"].asBoolean())
            // 5 of the 27 decided bookings were cancelled or never came; the two seeded stays were booked the day they arrived.
            assertEquals(19, demand["notices"].first { it["code"].asText() == "DEMAND_CANCELLED" }["params"]["percent"].asInt())
            val leads = demand["leadTimes"].associate { it["key"].asText() to it["count"].asInt() }
            assertTrue(leads.getValue("DAYS_1_3") >= 20 && leads.getValue("SAME_DAY") >= 2 && leads.getValue("OVER_30") == 0)
            assertTrue(demand["heatmap"].any { it["month"].asText() == "2026-07" })

            val cash = call(get("$base/analytics/cash?$ninety"), owner)
            assertTrue(cash["enough"].asBoolean())
            val periodSum = { direction: String ->
                jdbc.queryForObject(
                    "select coalesce(sum(amount),0) from cash_entries where accommodation_id='hotel-a' and direction=? " +
                        "and status='POSTED' and created_at >= ? and created_at < ?",
                    Long::class.java,
                    direction,
                    Timestamp.from(hanoiAt("2026-06-28")),
                    Timestamp.from(hanoiAt("2026-09-26")),
                )
            }
            assertEquals(periodSum("IN"), cash["income"].asLong())
            assertEquals(periodSum("OUT"), cash["expense"].asLong())
            assertEquals("WEEK", cash["unit"].asText())
            assertEquals(cash["income"].asLong(), cash["buckets"].sumOf { it["income"].asLong() })
            assertEquals(cash["expense"].asLong(), cash["buckets"].sumOf { it["expense"].asLong() })
            assertEquals(hanoiAt("2026-06-28").toString(), cash["buckets"].first()["from"].asText())
            assertEquals(hanoiAt("2026-09-26").toString(), cash["buckets"].last()["until"].asText())
            assertTrue(cash["methods"].any { it["key"].asText() == "BANK_TRANSFER" })
            assertTrue(cash["expenses"].any { it["key"].asText() == "SUPPLIER" && it["count"].asLong() > 0 })
            // The seeded 300 000 receivable is still open.
            assertEquals(300_000L, cash["notices"].first { it["code"].asText() == "CASH_RECEIVABLE_OPEN" }["params"]["amount"].asLong())
            // Another hotel's rows never show.
            assertEquals(0, call(get("/api/reporting/accommodations/hotel-b/analytics/guests?$ninety"), otherOwner)["bookings"].asInt())
        }

        private val hanoi = ZoneId.of("Asia/Ho_Chi_Minh")

        private fun hanoiAt(
            date: String,
            time: String = "00:00",
        ): Instant =
            LocalDate
                .parse(date)
                .atTime(java.time.LocalTime.parse(time))
                .atZone(hanoi)
                .toInstant()

        /** The analytics query of whole hotel dates: the first minute of [from] to the last minute of [to]. */
        private fun range(
            from: String,
            to: String,
            fromTime: String = "00:00",
            toTime: String = "23:59",
        ) = "from=${hanoiAt(from, fromTime)}&to=${hanoiAt(to, toTime)}"

        private fun analyticsBooking(
            id: String,
            source: String,
            status: String,
            day: LocalDate,
            nights: Int,
            nationality: String,
            gender: String,
            birthYear: Int,
        ) {
            val checkIn = Timestamp.from(day.atTime(7, 0).toInstant(ZoneOffset.UTC))
            val checkOut = Timestamp.from(day.plusDays(nights.toLong()).atTime(5, 0).toInstant(ZoneOffset.UTC))
            val created = Timestamp.from(day.minusDays(3).atTime(7, 0).toInstant(ZoneOffset.UTC))
            val stayed = status == "CHECKED_OUT"
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,confirmed_at," +
                    "checked_in_at,checked_out_at,cancelled_at,no_show_at,created_by_actor_type,created_by_actor_id,created_at," +
                    "updated_at) " +
                    "values (?,'hotel-a',?,'guest-binh',?,?,?,?,?,?,?,?,?,'OWNER','owner-a',?,now())",
                id,
                "BK-$id",
                source,
                status,
                checkIn,
                checkOut,
                created,
                if (stayed) checkIn else null,
                if (stayed) checkOut else null,
                if (status == "CANCELLED") checkIn else null,
                if (status == "NO_SHOW") checkIn else null,
                created,
            )
            val room = if (stayed) "r101" else null
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,code,room_id,room_type_id,rate_plan,base_amount," +
                    "room_total,status,starts_at,expires_at,checked_in_at,checked_out_at,created_at,updated_at) " +
                    "values ('BOOKING',?,'hotel-a',?,?,?,'std-hotel-a','DAY',0,0,?,?,?,?,?,?,now())",
                "res-$id",
                id,
                if (stayed) "AN%06d".format(analyticsSerial++) else null,
                room,
                if (stayed) "CHECKED_OUT" else status,
                checkIn,
                checkOut,
                if (stayed) checkIn else null,
                if (stayed) checkOut else null,
                created,
            )
            jdbc.update(
                "insert into guest_common(id,accommodation_id,guest_id,booking_id,is_primary,role,age_group,gender,birth_year," +
                    "nationality,created_at,updated_at) values (?,'hotel-a','guest-binh',?,true,'REPRESENTATIVE','ADULT',?,?,?,?,now())",
                "common-$id",
                id,
                gender,
                birthYear,
                nationality,
                created,
            )
        }

        private fun cashLine(
            id: String,
            direction: String,
            group: String,
            method: String,
            amount: Long,
            enteredAt: Instant,
        ) {
            jdbc.update(
                "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount,method,status,created_at," +
                    "updated_at) values (?,'hotel-a',?,?,?,?,?,'POSTED',?,?)",
                id,
                java.sql.Date.valueOf(enteredAt.atZone(hanoi).toLocalDate()),
                direction,
                group,
                amount,
                method,
                Timestamp.from(enteredAt),
                Timestamp.from(enteredAt),
            )
        }

        private fun nativeStay(
            id: String,
            roomCode: String,
            amount: Long,
            sharedFolio: String? = null,
        ): String {
            room("room-$id", roomCode, "std", "READY")
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-$id", "hotel-a", "G-$id", "Native $id", source = "WALKIN")
            val folioId = sharedFolio ?: "folio-$id"
            TransactionTemplate(transactions).executeWithoutResult {
                jdbc.update(
                    "INSERT INTO reservations(stay_kind,id,accommodation_id,code,room_id,room_type_id,rate_plan,starts_at,expires_at," +
                        "status,checked_in_at,base_amount,room_total,priced_dates,created_at,updated_at) " +
                        "VALUES ('WALK_IN',?,'hotel-a',?,?,?,'DAY',?,?,'IN_HOUSE',?,?,?,CAST(? AS jsonb),?,?)",
                    id,
                    "NA000$roomCode",
                    "room-$id",
                    "std-hotel-a",
                    Timestamp.from(START.minusSeconds(3600)),
                    Timestamp.from(START.plusSeconds(86_400)),
                    Timestamp.from(START.minusSeconds(3600)),
                    amount,
                    amount,
                    """[{"date":"$TODAY","amount":$amount}]""",
                    Timestamp.from(START.minusSeconds(3600)),
                    Timestamp.from(START.minusSeconds(3600)),
                )
                jdbc.update(
                    "INSERT INTO guest_common(id,accommodation_id,guest_id,reservation_id," +
                        "is_primary,role,age_group,created_at,updated_at) " +
                        "VALUES (?,'hotel-a',?,?,true,'REPRESENTATIVE','ADULT',?,?)",
                    "identity-$id",
                    "guest-$id",
                    id,
                    Timestamp.from(START),
                    Timestamp.from(START),
                )
                if (sharedFolio ==
                    null
                ) {
                    jdbc.update(
                        "INSERT INTO folios(id,accommodation_id,status,created_at,updated_at,primary_reservation_id) " +
                            "VALUES (?,'hotel-a','OPEN',?,?,?)",
                        folioId,
                        Timestamp.from(START),
                        Timestamp.from(START),
                        id,
                    )
                }
                jdbc.update(
                    "INSERT INTO folio_reservations(accommodation_id,folio_id,reservation_id,money_kind) " +
                        "VALUES ('hotel-a',?,?,'STAY'),('hotel-a',?,?,'SERVICE')",
                    folioId,
                    id,
                    folioId,
                    id,
                )
                jdbc.update(
                    "INSERT INTO folio_charges(id,accommodation_id,folio_id,type,money_kind," +
                        "description,quantity,unit_amount,amount,vat_percent,vat_amount," +
                        "ref_type,ref_id,created_at,updated_at,origin_reservation_id) " +
                        "VALUES (?,'hotel-a',?,'ROOM','STAY','Native room',1,?,?,10,?,'RESERVATION',?,?,?,?)",
                    "charge-$id",
                    folioId,
                    amount,
                    amount,
                    amount / 10,
                    id,
                    Timestamp.from(START),
                    Timestamp.from(START),
                    id,
                )
            }
            return folioId
        }

        private fun serviceMovement(
            id: String,
            folioId: String,
            reservationId: String,
            amount: Long,
            at: Instant,
        ) {
            jdbc.update(
                "INSERT INTO folio_charges(id,accommodation_id,folio_id,type,money_kind," +
                    "description,quantity,unit_amount,amount,vat_percent,vat_amount," +
                    "created_at,updated_at,origin_reservation_id) VALUES (?,'hotel-a',?,'SERVICE','SERVICE','Native service',1,?,?,10,?,?,?,?)",
                id,
                folioId,
                amount,
                amount,
                amount / 10,
                Timestamp.from(at),
                Timestamp.from(at),
                reservationId,
            )
            jdbc.update(
                "INSERT INTO billing_service_revenue_entries(id,accommodation_id," +
                    "folio_id,charge_id,amount,vat_amount,posted_at,origin_reservation_id) " +
                    "VALUES (?,'hotel-a',?,?,?,?,?,?)",
                "journal-$id",
                folioId,
                id,
                amount,
                amount / 10,
                Timestamp.from(at),
                reservationId,
            )
        }

        private fun room(
            id: String,
            code: String,
            type: String,
            status: String,
            active: Boolean = true,
            scope: String = "hotel-a",
        ) {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,is_active,created_at,updated_at) " +
                    "values (?,?,?,?,?,?,?,TIMESTAMPTZ '2026-01-01T00:00:00Z',TIMESTAMPTZ '2026-01-01T00:00:00Z')",
                id,
                scope,
                code,
                "$type-$scope",
                "floor-$scope",
                "$status-$scope",
                active,
            )
            jdbc.update(
                "INSERT INTO room_capacity_history_coverage(room_id, accommodation_id, known_from) VALUES (?," +
                    "?,TIMESTAMPTZ '2026-01-01T00:00:00Z')",
                id,
                scope,
            )
            if (active) {
                jdbc.update(
                    "INSERT INTO room_active_periods(id,accommodation_id,room_id,started_at) VALUES (?,?,?," +
                        "TIMESTAMPTZ '2026-01-01T00:00:00Z')",
                    "capacity-$id",
                    scope,
                    id,
                )
            }
        }

        /** A checked-in booking with one in-house room and its live Guest QR stay. */
        private fun booking(
            id: String,
            code: String,
            source: String,
            guest: String,
            checkIn: String,
            checkOut: String,
            room: String,
            type: String,
            total: Long,
        ) {
            val from = Timestamp.from(Instant.parse(checkIn))
            val to = Timestamp.from(Instant.parse(checkOut))
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,confirmed_at," +
                    "checked_in_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,'hotel-a',?,?,?,'CHECKED_IN',?,?,?,?,'OWNER','owner-a',?,now())",
                id,
                code,
                guest,
                source,
                from,
                to,
                from,
                from,
                from,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,code,room_id,room_type_id,rate_plan,base_amount," +
                    "room_total,status,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "values ('BOOKING',?,'hotel-a',?,?,?,?,'DAY',?,?,'IN_HOUSE',?,?,?,?,?)",
                "res-$id",
                id,
                code.replace("-", "").padEnd(8, '0').take(8),
                room,
                "$type-hotel-a",
                total,
                total,
                from,
                to,
                from,
                from,
                from,
            )
        }

        /** A line of a kind no service writes any more: reports keep reading what older bookings hold. */
        private fun legacyFolioLine(
            id: String,
            type: String,
            amount: Long,
            refType: String,
            refId: String,
        ) {
            val at = Timestamp.from(clock.now)
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description," +
                    "quantity,unit_amount,amount,ref_type,ref_id," +
                    "origin_reservation_id,created_at,updated_at) " +
                    "select ?,accommodation_id,id,?,'STAY','Khách quen',1,?,?,?,?,'res-bk-cancel',?,? " +
                    "from folios where booking_id='bk-cancel'",
                id,
                type,
                amount,
                amount,
                refType,
                refId,
                at,
                at,
            )
        }

        private fun checkOut(
            id: String,
            room: String,
            at: String,
        ) {
            val time = Timestamp.from(Instant.parse(at))
            jdbc.update("update bookings set status='CHECKED_OUT', checked_out_at=? where id=?", time, id)
            jdbc.update("update reservations set status='CHECKED_OUT', checked_out_at=?, updated_at=? where booking_id=?", time, time, id)
            jdbc.update("update reservations set expires_at=?, updated_at=? where id=?", time, time, "res-$id")
            jdbc.update("update rooms set room_status_id='READY-hotel-a' where id=?", room)
        }

        private fun staff(
            id: String,
            permissions: List<String>,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,'hotel-a',?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at," +
                    "updated_at) values (?,'hotel-a',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                    "updated_at) values (?,'hotel-a',0,now(),now())",
                id,
            )
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel-a',?)",
                    id,
                    permission,
                )
            }
        }

        private fun raw(
            request: MockHttpServletRequestBuilder,
            token: String?,
        ): MockHttpServletResponse {
            if (token != null) request.header("Authorization", "Bearer $token")
            return mvc.perform(request).andReturn().response
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = raw(request, token)
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            val text = if (response.contentType?.startsWith("application/json") == false) "" else response.contentAsString
            return if (text.isBlank()) json.createObjectNode() else json.readTree(text)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }
    }
