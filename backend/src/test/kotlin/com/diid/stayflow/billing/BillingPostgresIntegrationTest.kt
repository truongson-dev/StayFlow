package com.diid.stayflow.billing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.command.CapturedChargeVat
import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.command.UpdateServiceChargeCommand
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioBalanceUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadPostedRevenueFactsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.UpdateServiceChargeUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.query.PostedRevenueFactsQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.BookedRoomFixtures
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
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
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.sql.Timestamp
import java.text.Normalizer
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@SpringBootTest
@AutoConfigureMockMvc
@Import(BillingPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class BillingPostgresIntegrationTest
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
        private val postCharge: PostChargeUseCase,
        private val updateService: UpdateServiceChargeUseCase,
        private val readBalance: ReadFolioBalanceUseCase,
        private val closeFolio: CloseFolioUseCase,
        private val cancelFolio: CancelFolioUseCase,
        private val readLines: ReadFolioLinesUseCase,
        private val revenueFacts: ReadPostedRevenueFactsUseCase,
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
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private val TODAY = LocalDate.parse("2026-09-25")
            private val CLERK = BillingActorReference("STAFF", "cashier")
            private val BILLING_PERMISSIONS =
                listOf(
                    "billing.folio.read",
                    "billing.folio.adjust",
                    "billing.payment.create",
                    "billing.payment.refund",
                    "finance.cash_shift.open",
                )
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
            fun billingTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var cashier: String
        private lateinit var viewer: String
        private val base = "/api/billing/accommodations/hotel-a/bookings"

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                val email = "$id@example.test"
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    email,
                    LoginIdentityFixture.forEmail(jdbc, email, hash),
                    id,
                )
            }
            for ((id, ownerId, profile) in listOf(
                Triple("hotel-a", "owner-a", "StayFlow"),
                Triple("hotel-b", "owner-b", "StayFlow"),
                Triple("hotel-ext", "owner-a", "EXTERNAL"),
            )) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active',?,now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                    profile,
                )
                com.diid.stayflow.guest.GuestFixtures.insert(
                    jdbc,
                    "guest-$id",
                    id,
                    "G-$id",
                    "Guest $id",
                )
            }
            // These cash-shift scenarios explicitly configure DAILY; unconfigured hotels now use OFF.
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('cash-daily',?,'finance.cash_shift_mode',cast(? as jsonb),now(),now())",
                "hotel-a",
                """{"mode":"DAILY","businessDayClosesAt":"06:00"}""",
            )
            for ((id, scope, status) in listOf(
                Triple("bk-hold", "hotel-a", "HOLD"),
                Triple("bk-conf", "hotel-a", "CONFIRMED"),
                Triple("bk-in", "hotel-a", "CHECKED_IN"),
                Triple("bk-out", "hotel-a", "CHECKED_OUT"),
                Triple("bk-cancel", "hotel-a", "CONFIRMED"),
                Triple("bk-b", "hotel-b", "CONFIRMED"),
                Triple("bk-ext", "hotel-ext", "CONFIRMED"),
            )) {
                booking(id, scope, status)
            }
            booking("bk-ota", "hotel-a", "CHECKED_IN", source = "AGODA")
            for (scope in listOf("hotel-a", "hotel-b")) BookedRoomFixtures.catalog(jdbc, scope)
            for ((id, scope, status) in listOf(
                Triple("bk-hold", "hotel-a", "PENDING"),
                Triple("bk-conf", "hotel-a", "PENDING"),
                Triple("bk-in", "hotel-a", "IN_HOUSE"),
                Triple("bk-out", "hotel-a", "CHECKED_OUT"),
                Triple("bk-cancel", "hotel-a", "PENDING"),
                Triple("bk-ota", "hotel-a", "IN_HOUSE"),
                Triple("bk-b", "hotel-b", "PENDING"),
            )) {
                for (index in 0..1) {
                    val starts = START.minus(Duration.ofHours(1))
                    BookedRoomFixtures.room(jdbc, scope, id, "$id-room-$index", status, starts, START.plus(Duration.ofDays(2)))
                }
            }
            openFolio.execute(OpenFolioCommand("hotel-a", "bk-ota"))
            for ((id, scope) in listOf("bk-hold" to "hotel-a", "bk-conf" to "hotel-a", "bk-in" to "hotel-a", "bk-out" to "hotel-a")) {
                openFolio.execute(OpenFolioCommand(scope, id))
            }
            openFolio.execute(OpenFolioCommand("hotel-a", "bk-cancel"))
            openFolio.execute(OpenFolioCommand("hotel-b", "bk-b"))
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) values ('folio-ext','hotel-ext','bk-ext','OPEN',now(),now())",
            )
            for ((id, scope) in listOf(
                "bk-hold" to "hotel-a",
                "bk-conf" to "hotel-a",
                "bk-in" to "hotel-a",
                "bk-out" to "hotel-a",
                "bk-cancel" to "hotel-a",
                "bk-ota" to "hotel-a",
                "bk-b" to "hotel-b",
            )) {
                BookedRoomFixtures.link(jdbc, scope, id, "$id-room-0")
            }
            staff("cashier", BILLING_PERMISSIONS)
            staff("viewer", listOf("billing.folio.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        @Test fun `a charge on a booking with several rooms must name its room`() {
            replaceRooms.execute(rooms("bk-conf", 200_000, 100_000))
            val minibar = PostChargeCommand("hotel-a", "bk-conf", "EXTRA", "CHECKOUT_EXTRA", "minibar", "Minibar", 1, 10_000)
            val refused = assertThrows(BillingOperationException::class.java) { postCharge.execute(minibar) }
            assertEquals("BILLING_INVALID_INPUT", refused.code)
            val named = postCharge.execute(minibar.copy(originReservationId = "bk-conf-room-1")).charge
            assertEquals("bk-conf-room-1", named.originReservationId)
            val other = minibar.copy(refId = "minibar-other", originReservationId = "bk-in-room-0")
            val foreign = assertThrows(BillingOperationException::class.java) { postCharge.execute(other) }
            assertEquals("BILLING_NOT_FOUND", foreign.code)
        }

        @Test fun `billing requires authentication permission and the caller's accommodation`() {
            call(get("$base/bk-conf/folio"), null, expected = 401)
            assertEquals("BILLING_FORBIDDEN", call(pay("bk-conf", "k1"), viewer, payment(1_000, "CARD"), 403)["code"].asText())
            call(refund("bk-conf", "k2"), viewer, refundBody(1_000), 403)
            call(post("$base/bk-conf/folio/adjustments"), viewer, mapOf("amount" to 1_000, "reason" to "fix"), 403)
            assertEquals("OPEN", call(get("$base/bk-conf/folio"), viewer)["status"].asText())
            // A foreign accommodation is reported as missing, never as someone else's.
            assertEquals("BILLING_NOT_FOUND", call(get("$base/bk-conf/folio"), otherOwner, expected = 404)["code"].asText())
            call(get("/api/billing/accommodations/hotel-b/bookings/bk-b/folio"), cashier, expected = 404)
            // A booking of another accommodation does not resolve under this one.
            assertEquals("BILLING_NOT_FOUND", call(get("$base/bk-b/folio"), owner, expected = 404)["code"].asText())
            call(pay("bk-b", "k3"), owner, payment(1_000, "CARD"), 404)
            assertEquals(0, count("select count(*) from payments"))
        }

        @Test fun `writes need StayFlow as the accommodation's PMS`() {
            val ext = "/api/billing/accommodations/hotel-ext/bookings/bk-ext"
            call(get("$ext/folio"), owner)
            val failure = call(post("$ext/payments").header("Idempotency-Key", "e1"), owner, payment(1_000, "CARD"), 409)
            assertEquals("BILLING_PMS_MODE_EXTERNAL", failure["code"].asText())
            call(post("$ext/folio/adjustments"), owner, mapOf("amount" to 1_000, "reason" to "fix"), 409)
            val system = assertThrows(BillingOperationException::class.java) { openFolio.execute(OpenFolioCommand("hotel-ext", "bk-ext")) }
            assertEquals("BILLING_PMS_MODE_EXTERNAL", system.code)
            assertEquals(0, count("select count(*) from cash_entries"))
        }

        @Test fun `payments before check-in are deposits and after it room payments`() {
            val balance = replaceRooms.execute(rooms("bk-conf", 500_000, 300_000, discount = 100_000))
            assertEquals(700_000, balance.total)
            val deposit = call(pay("bk-conf", "dep-1"), cashier, payment(200_000, "CARD", reference = "POS-1"), 201)
            assertEquals(500_000, deposit["balance"].asLong())
            assertFalse(deposit["idempotent"].asBoolean())
            assertTrue(deposit["payment"]["cashShiftId"].isNull)
            assertEquals("DEPOSIT", cashGroup(deposit))
            assertEquals("IN|PAYMENT", cashRow(deposit, "direction||'|'||ref_type"))
            call(pay("bk-hold", "dep-2"), cashier, payment(50_000, "BANK_TRANSFER"), 201).let { assertEquals("DEPOSIT", cashGroup(it)) }
            replaceRooms.execute(rooms("bk-in", 400_000))
            val room = call(pay("bk-in", "room-1"), owner, payment(100_000, "EWALLET"), 201)
            assertEquals("ROOM_PAYMENT", cashGroup(room))
            assertEquals("OWNER", room["payment"]["receivedBy"]["type"].asText())

            val folio = call(get("$base/bk-conf/folio"), viewer)
            assertEquals(700_000, folio["total"].asLong())
            assertEquals(200_000, folio["paid"].asLong())
            assertEquals(500_000, folio["balance"].asLong())
            assertEquals(listOf("ROOM", "ROOM", "DISCOUNT", "DISCOUNT"), folio["charges"].map { it["type"].asText() })
            // The voucher is shared across the rooms by price, so each room carries its part.
            val shares = listOf(folio["charges"][2], folio["charges"][3]).map { it["amount"].asLong() }
            assertEquals(listOf(-62_500L, -37_500L), shares.sorted())
            assertEquals(1, folio["payments"].size())
        }

        @Test fun `payments follow the booking and folio state`() {
            val out = call(pay("bk-out", "o1"), cashier, payment(1_000, "CARD"), 409)
            assertEquals("BILLING_PAYMENT_NOT_ALLOWED", out["code"].asText())
            assertEquals("CHECKED_OUT", out["params"]["status"].asText())
            replaceRooms.execute(rooms("bk-in", 100_000))
            call(pay("bk-in", "i1"), cashier, payment(100_000, "CARD"), 201)
            assertEquals("CLOSED", closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in")).status)
            assertEquals("BILLING_FOLIO_CLOSED", call(pay("bk-in", "i2"), cashier, payment(1_000, "CARD"), 409)["code"].asText())
            call(pay("bk-conf", "bad"), cashier, mapOf("amount" to 0, "method" to "CARD"), 400).let {
                assertEquals("amount", it["params"]["field"].asText())
            }
            call(pay("bk-conf", "bad"), cashier, mapOf("amount" to 10, "method" to "GOLD"), 400).let {
                assertEquals("method", it["params"]["field"].asText())
            }
            call(pay("bk-conf", "bad"), cashier, mapOf("amount" to 1.5, "method" to "CARD"), 400).let {
                assertEquals("amount", it["params"]["field"].asText())
            }
            call(pay("bk-conf", "bad"), cashier, mapOf("amount" to 10, "method" to "CARD", "extra" to 1), 400).let {
                assertEquals("extra", it["params"]["field"].asText())
            }
            call(post("$base/bk-conf/payments"), cashier, payment(10, "CARD"), 400).let {
                assertEquals("Idempotency-Key", it["params"]["field"].asText())
            }
            call(pay("bk-missing", "m1"), cashier, payment(10, "CARD"), 404)
            assertEquals(1, count("select count(*) from payments"))
        }

        @Test fun `refunds return at most the overpayment as a new cash out line`() {
            replaceRooms.execute(rooms("bk-in", 100_000))
            val paid = call(pay("bk-in", "p1"), cashier, payment(150_000, "CARD"), 201)
            assertEquals(-50_000, paid["balance"].asLong())
            val over = call(refund("bk-in", "r1"), cashier, refundBody(60_000), 409)
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", over["code"].asText())
            assertEquals(50_000, over["params"]["overpayment"].asLong())
            call(refund("bk-in", "r2"), cashier, mapOf("amount" to 10_000, "method" to "CARD"), 400).let {
                assertEquals("reason", it["params"]["field"].asText())
            }
            val back = call(refund("bk-in", "r3"), cashier, refundBody(50_000), 201)
            assertEquals(0, back["balance"].asLong())
            assertEquals("REFUND", back["payment"]["kind"].asText())
            assertEquals("Overpaid", back["payment"]["note"].asText())
            assertEquals("OUT|REFUND", cashRow(back, "direction||'|'||group_code"))
            // The original payment's line is untouched: a refund is its own cash line, not a reversal.
            assertEquals("POSTED", cashRow(paid, "status"))
            assertEquals(2, count("select count(*) from cash_entries where ref_type='PAYMENT'"))
            // Only an overpayment is refundable: a folio still owing refunds nothing.
            call(refund("bk-conf", "r4"), cashier, refundBody(1), 409)
        }

        @Test fun `an idempotency key replays its payment and rejects another request`() {
            val first = call(pay("bk-conf", "same"), cashier, payment(10_000, "CARD"), 201)
            val replay = call(pay("bk-conf", "same"), cashier, payment(10_000, "CARD"), 201)
            assertTrue(replay["idempotent"].asBoolean())
            assertEquals(first["payment"]["id"], replay["payment"]["id"])
            assertEquals(first["balance"], replay["balance"])
            val changed = call(pay("bk-conf", "same"), cashier, payment(20_000, "CARD"), 409)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", changed["code"].asText())
            call(pay("bk-hold", "same"), cashier, payment(10_000, "CARD"), 409)
            call(refund("bk-conf", "same"), cashier, refundBody(10_000), 409)
            assertEquals(1, count("select count(*) from payments"))
            assertEquals(1, count("select count(*) from cash_entries"))
        }

        @Test fun `concurrent retries of one idempotency key store one payment and one cash line`() {
            val results = race(6) { call(pay("bk-conf", "race"), cashier, payment(10_000, "CARD"), null) }
            assertTrue(results.all { it.first == 201 }, results.toString())
            assertEquals(1, results.map { it.second["payment"]["id"].asText() }.toSet().size)
            assertEquals(1, results.count { !it.second["idempotent"].asBoolean() })
            assertEquals(1, count("select count(*) from payments where idempotency_key='race'"))
            assertEquals(1, count("select count(*) from cash_entries"))
        }

        @Test fun `cash waits for an open shift and the shift gate keeps finance's code`() {
            val gate = call(pay("bk-conf", "c1"), cashier, payment(10_000, "CASH"), 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", gate["code"].asText())
            assertEquals(0, count("select count(*) from payments"))
            val shift =
                call(
                    post("/api/finance/accommodations/hotel-a/cash-shifts"),
                    cashier,
                    mapOf("openingCash" to 0),
                    201,
                )["id"].asText()
            val cash = call(pay("bk-conf", "c1"), cashier, payment(10_000, "CASH"), 201)
            assertEquals(shift, cash["payment"]["cashShiftId"].asText())
            assertEquals(shift, cashRow(cash, "cash_shift_id"))
            clock.now = START.plus(Duration.ofDays(1))
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            assertEquals("FINANCE_SHIFT_OVERDUE", call(pay("bk-conf", "c2"), cashier, payment(10_000, "CASH"), 409)["code"].asText())
            call(pay("bk-conf", "c3"), cashier, payment(10_000, "CARD"), 201)
        }

        @Test fun `partial receivable refund and unpaid credit keep settlement history and remaining consistent`() {
            replaceRooms.execute(rooms("bk-ota", 500_000))
            val paid = call(pay("bk-ota", "part-source"), cashier, payment(500_000, "OTA_COLLECT"), 201)
            val source = paid["payment"]["id"].asText()
            val debt = paid["payment"]["debtId"].asText()
            call(
                post("/api/finance/accommodations/hotel-a/debts/$debt/settlements").header("Idempotency-Key", "partial-collection"),
                owner,
                mapOf("amount" to 200_000, "method" to "BANK_TRANSFER"),
                201,
            )
            call(post("$base/bk-ota/folio/adjustments"), cashier, mapOf("amount" to -150_000, "reason" to "Room reduction"), 201)
            call(
                refund("bk-ota", "part-payout"),
                cashier,
                mapOf(
                    "amount" to 100_000,
                    "method" to "BANK_TRANSFER",
                    "reason" to "Return collected funds",
                    "sourcePaymentId" to source,
                ),
                201,
            )
            assertEquals("400000|100000", jdbc.queryForObject("select total||'|'||settled from debts where id=?", String::class.java, debt))
            call(
                refund("bk-ota", "part-credit"),
                cashier,
                mapOf(
                    "amount" to 50_000,
                    "method" to "OTA_COLLECT",
                    "reason" to "Credit unpaid funds",
                ),
                201,
            )
            assertEquals("350000|100000", jdbc.queryForObject("select total||'|'||settled from debts where id=?", String::class.java, debt))
            assertEquals(200_000L, jdbc.queryForObject("select amount from debt_settlements where debt_id=?", Long::class.java, debt))
            assertEquals(100_000L, jdbc.queryForObject("select amount from debt_refunds where debt_id=?", Long::class.java, debt))
            assertEquals(0, call(get("$base/bk-ota/folio"), viewer)["balance"].asLong())
        }

        @Test fun `explicit settled receivable refunds preserve provenance money caps and replay`() {
            replaceRooms.execute(rooms("bk-ota", 500_000))
            val paid = call(pay("bk-ota", "source-ota"), cashier, payment(500_000, "OTA_COLLECT"), 201)
            val source = paid["payment"]["id"].asText()
            val debt = paid["payment"]["debtId"].asText()
            call(
                post("/api/finance/accommodations/hotel-a/debts/$debt/settlements").header("Idempotency-Key", "collected"),
                owner,
                mapOf("amount" to 500_000, "method" to "BANK_TRANSFER"),
                201,
            )
            call(post("$base/bk-ota/folio/adjustments"), cashier, mapOf("amount" to -100_000, "reason" to "Rate correction"), 201)
            val sources = call(get("$base/bk-ota/folio"), viewer)["settledReceivableRefundSources"]
            assertEquals(source, sources.single()["sourcePaymentId"].asText())
            assertEquals(500_000, sources.single()["settledRefundable"].asLong())
            val body =
                mapOf(
                    "amount" to 100_000,
                    "method" to "BANK_TRANSFER",
                    "reason" to "Return collected excess",
                    "sourcePaymentId" to source,
                )
            // Other folios and uncollected desk money cannot claim these funds.
            replaceRooms.execute(rooms("bk-conf", 200_000))
            val wrong = call(refund("bk-conf", "wrong-source"), cashier, body, 409)
            assertEquals("BILLING_REFUND_SOURCE_UNAVAILABLE", wrong["code"].asText())
            assertEquals(
                "FINANCE_SHIFT_REQUIRED",
                call(
                    refund("bk-ota", "cash-without-shift"),
                    cashier,
                    body + ("method" to "CASH"),
                    409,
                )["code"].asText(),
            )
            assertEquals(0, count("select count(*) from debt_refunds"))
            assertEquals(
                "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                call(
                    refund("bk-ota", "too-much"),
                    cashier,
                    body + ("amount" to 100_001),
                    409,
                )["code"].asText(),
            )
            val results = race(4) { call(refund("bk-ota", "settled-once"), cashier, body, null) }
            assertTrue(results.all { it.first == 201 }, results.toString())
            assertEquals(1, results.map { it.second["payment"]["id"].asText() }.toSet().size)
            val returned = results.first().second["payment"]
            assertEquals(source, returned["sourcePaymentId"].asText())
            assertEquals(debt, returned["debtId"].asText())
            assertFalse(returned["cashEntryId"].isNull)
            assertEquals(1, count("select count(*) from debt_refunds"))
            assertEquals(1, count("select count(*) from debt_settlements"))
            assertEquals(400_000L, jdbc.queryForObject("select total from debts where id=?", Long::class.java, debt))
            assertEquals(400_000L, jdbc.queryForObject("select settled from debts where id=?", Long::class.java, debt))
            // Fully refund the remainder: zero void debt, immutable settlement and two refund records.
            call(post("$base/bk-ota/folio/adjustments"), cashier, mapOf("amount" to -400_000, "reason" to "Remaining room discount"), 201)
            assertEquals(
                "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                call(
                    refund("bk-ota", "ordinary-not-received"),
                    cashier,
                    refundBody(1),
                    409,
                )["code"].asText(),
            )
            call(refund("bk-ota", "settled-rest"), cashier, body + ("amount" to 400_000), 201)
            assertEquals(
                "0|0|VOID",
                jdbc.queryForObject("select total||'|'||settled||'|'||status from debts where id=?", String::class.java, debt),
            )
            assertEquals(2, count("select count(*) from debt_refunds"))
            assertEquals(0, call(get("$base/bk-ota/folio"), viewer)["balance"].asLong())
            assertEquals(
                "BILLING_IDEMPOTENCY_CONFLICT",
                call(
                    refund("bk-ota", "settled-once"),
                    cashier,
                    body + ("sourcePaymentId" to "different"),
                    409,
                )["code"].asText(),
            )
        }

        @Test fun `OTA credit skips a newer settled debt and credits the older outstanding debt`() {
            replaceRooms.execute(rooms("bk-ota", 600_000))
            val first = call(pay("bk-ota", "older"), cashier, payment(300_000, "OTA_COLLECT"), 201)
            clock.now = START.plusSeconds(1)
            val second = call(pay("bk-ota", "newer"), cashier, payment(300_000, "OTA_COLLECT"), 201)
            val olderDebt = first["payment"]["debtId"].asText()
            val newerDebt = second["payment"]["debtId"].asText()
            call(
                post("/api/finance/accommodations/hotel-a/debts/$newerDebt/settlements").header("Idempotency-Key", "settle-newer"),
                owner,
                mapOf("amount" to 300_000, "method" to "BANK_TRANSFER"),
                201,
            )
            call(post("$base/bk-ota/folio/adjustments"), cashier, mapOf("amount" to -100_000, "reason" to "Rate correction"), 201)
            val credited =
                call(
                    refund("bk-ota", "credit-older"),
                    cashier,
                    mapOf("amount" to 100_000, "method" to "OTA_COLLECT", "reason" to "Rate correction"),
                    201,
                )
            assertEquals(olderDebt, credited["payment"]["debtId"].asText())
            assertEquals(200_000L, jdbc.queryForObject("select total from debts where id=?", Long::class.java, olderDebt))
            assertEquals(300_000L, jdbc.queryForObject("select settled from debts where id=?", Long::class.java, newerDebt))
            assertEquals(0, credited["balance"].asLong())
        }

        @Test fun `OTA_COLLECT opens a receivable against the OTA and never touches the cash book or a shift`() {
            replaceRooms.execute(rooms("bk-ota", 500_000))
            // No cash shift is open: money the OTA collects never reaches the drawer.
            val ota = call(pay("bk-ota", "ota-1"), cashier, payment(500_000, "OTA_COLLECT", reference = "AGD-77"), 201)
            assertEquals(0, ota["balance"].asLong())
            assertTrue(ota["payment"]["cashEntryId"].isNull)
            assertTrue(ota["payment"]["cashShiftId"].isNull)
            val debtId = ota["payment"]["debtId"].asText()
            val debt = jdbc.queryForMap("select * from debts where id = ?", debtId)
            assertEquals("AR", debt["kind"])
            assertEquals("Agoda", debt["party_name"])
            assertEquals(500_000L, debt["total"])
            assertEquals("bk-ota", debt["booking_id"])
            assertEquals("FOLIO_PAYMENT", debt["source_type"])
            assertEquals(ota["payment"]["id"].asText(), debt["source_id"])
            assertEquals("BK-OTA · AGD-77", debt["note"])
            assertEquals(0, count("select count(*) from cash_entries"))
            assertTrue(
                call(pay("bk-ota", "ota-1"), cashier, payment(500_000, "OTA_COLLECT", reference = "AGD-77"), 201)["idempotent"].asBoolean(),
            )
            // It settles at most the balance due, and only a booking that came from an OTA.
            val over = call(pay("bk-ota", "ota-2"), cashier, payment(1, "OTA_COLLECT"), 409)
            assertEquals("BILLING_RECEIVABLE_EXCEEDS_BALANCE", over["code"].asText())
            assertEquals(0, over["params"]["balance"].asLong())
            replaceRooms.execute(rooms("bk-in", 100_000))
            assertEquals(
                "BILLING_OTA_COLLECT_NEEDS_OTA_BOOKING",
                call(pay("bk-in", "ota-3"), cashier, payment(100_000, "OTA_COLLECT"), 409)["code"].asText(),
            )

            // A lower bill is given back by crediting the OTA's receivable, never as money the desk did not receive.
            val lowered = call(post("$base/bk-ota/folio/adjustments"), cashier, mapOf("amount" to -100_000, "reason" to "Rate fix"), 201)
            assertEquals(-100_000, lowered["balance"].asLong())
            val money = call(refund("bk-ota", "ota-r1"), cashier, refundBody(1), 409)
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", money["code"].asText())
            assertEquals(0, money["params"]["overpayment"].asLong())
            val back = mapOf("amount" to 100_000, "method" to "OTA_COLLECT", "reason" to "Rate fix")
            val credited = call(refund("bk-ota", "ota-r2"), cashier, back, 201)
            assertEquals(0, credited["balance"].asLong())
            assertEquals(debtId, credited["payment"]["debtId"].asText())
            assertEquals(400_000L, jdbc.queryForObject("select total from debts where id = ?", Long::class.java, debtId))
            assertEquals(0, count("select count(*) from cash_entries"))
            assertEquals(0, count("select count(*) from cash_shifts"))
            val folio = call(get("$base/bk-ota/folio"), viewer)
            assertEquals(400_000, folio["paid"].asLong())
            assertEquals(listOf("OTA_COLLECT", "OTA_COLLECT"), folio["payments"].map { it["method"].asText() })
        }

        @Test fun `a transfer settles the remaining balance with a receivable that finance collects later`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            call(pay("bk-in", "card"), cashier, payment(100_000, "CARD"), 201)
            val transfer = "$base/bk-in/receivable-transfers"
            val body = mapOf("amount" to 200_000, "partyName" to " Công ty ABC ", "note" to "HĐ 12")
            // Extending credit is its own permission, beyond taking payments.
            assertEquals("BILLING_FORBIDDEN", call(post(transfer).header("Idempotency-Key", "t0"), cashier, body, 403)["code"].asText())
            val changed = call(post(transfer).header("Idempotency-Key", "t0"), owner, body + ("amount" to 150_000), 409)
            assertEquals("BILLING_TRANSFER_BALANCE_CHANGED", changed["code"].asText())
            assertEquals(200_000, changed["params"]["balance"].asLong())
            call(post(transfer).header("Idempotency-Key", "t0"), owner, mapOf("amount" to 200_000), 400).let {
                assertEquals("partyName", it["params"]["field"].asText())
            }
            call(
                pay("bk-in", "t0"),
                owner,
                payment(200_000, "DIRECT_BILL"),
                400,
            ).let { assertEquals("method", it["params"]["field"].asText()) }

            val moved = call(post(transfer).header("Idempotency-Key", "t1"), owner, body, 201)
            assertEquals(0, moved["balance"].asLong())
            assertEquals("DIRECT_BILL", moved["payment"]["method"].asText())
            assertTrue(moved["payment"]["cashEntryId"].isNull)
            assertTrue(call(post(transfer).header("Idempotency-Key", "t1"), owner, body, 201)["idempotent"].asBoolean())
            val other = call(post(transfer).header("Idempotency-Key", "t1"), owner, body + ("partyName" to "Công ty XYZ"), 409)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", other["code"].asText())
            val debtId = moved["payment"]["debtId"].asText()
            val debt = jdbc.queryForMap("select * from debts where id = ?", debtId)
            assertEquals("Công ty ABC", debt["party_name"])
            assertEquals("BK-IN · HĐ 12", debt["note"])
            assertEquals(200_000L, debt["total"])
            assertEquals("bk-in", debt["booking_id"])
            // The folio is settled by the receivable and closes at checkout; only the card reached the cash book.
            assertEquals("CLOSED", closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in")).status)
            assertEquals(1, count("select count(*) from cash_entries"))
            // A deposit is never transferred.
            replaceRooms.execute(rooms("bk-conf", 100_000))
            val early =
                call(post("$base/bk-conf/receivable-transfers").header("Idempotency-Key", "t2"), owner, body + ("amount" to 100_000), 409)
            assertEquals("BILLING_PAYMENT_NOT_ALLOWED", early["code"].asText())

            // Finance collects it later: cash still needs an open shift, a transfer settles it outright.
            val settle = post("/api/finance/accommodations/hotel-a/debts/$debtId/settlements")
            val cash = call(settle.header("Idempotency-Key", "s1"), owner, mapOf("amount" to 200_000, "method" to "CASH"), 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", cash["code"].asText())
            val bank = mapOf("amount" to 200_000, "method" to "BANK_TRANSFER")
            call(post("/api/finance/accommodations/hotel-a/debts/$debtId/settlements").header("Idempotency-Key", "s2"), owner, bank, 201)
            assertEquals("SETTLED", jdbc.queryForObject("select status from debts where id = ?", String::class.java, debtId))
            assertEquals(
                "IN|DEBT_SETTLEMENT",
                jdbc.queryForObject(
                    "select direction||'|'||ref_type from cash_entries where ref_type='DEBT_SETTLEMENT'",
                    String::class.java,
                ),
            )
        }

        @Test fun `a transfer keeps the contact it was given on the debt it opens`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            val transfer = { key: String -> post("$base/bk-in/receivable-transfers").header("Idempotency-Key", key) }
            val contact = mapOf("contactName" to " Chị Lan ", "contactPhone" to "0901 234 567", "contactEmail" to "lan@abc.vn")
            val body = mapOf("amount" to 300_000, "partyName" to "Cty ABC") + contact

            // Finance judges a contact like any debt's, and its refusal leaves neither money nor debt behind.
            call(transfer("contact"), owner, body + ("contactEmail" to "not-an-email"), 400).let {
                assertEquals("FINANCE_INVALID_INPUT", it["code"].asText())
                assertEquals("contactEmail", it["params"]["field"].asText())
            }
            val longPhone = call(transfer("contact"), owner, body + ("contactPhone" to "1".repeat(41)), 400)
            assertEquals("contactPhone", longPhone["params"]["field"].asText())
            assertEquals(0, count("select count(*) from debts"))
            assertEquals(0, count("select count(*) from payments"))

            val moved = call(transfer("contact"), owner, body, 201)
            val debt = jdbc.queryForMap("select * from debts where id = ?", moved["payment"]["debtId"].asText())
            assertEquals("Chị Lan", debt["contact_name"])
            assertEquals("0901 234 567", debt["contact_phone"])
            assertEquals("lan@abc.vn", debt["contact_email"])

            // A retry only replays the same intent: trimming aside, another contact is another request.
            assertTrue(call(transfer("contact"), owner, body + ("contactName" to "Chị Lan"), 201)["idempotent"].asBoolean())
            val otherContact = call(transfer("contact"), owner, body + ("contactPhone" to "0902"), 409)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", otherContact["code"].asText())
            val noContact = call(transfer("contact"), owner, mapOf("amount" to 300_000, "partyName" to "Cty ABC"), 409)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", noContact["code"].asText())
            assertEquals(1, count("select count(*) from debts"))
        }

        @Test fun `a transfer by folio stores its contact too`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            val body = mapOf("amount" to 300_000, "partyName" to "Cty ABC", "contactPhone" to "0901")
            val moved = call(folioTransfer("bk-in", "folio"), owner, body, 201)
            val debtId = moved["payment"]["debtId"].asText()
            assertEquals("0901", jdbc.queryForObject("select contact_phone from debts where id = ?", String::class.java, debtId))
        }

        @Test fun `a blank contact is no contact, also for the retry of the same transfer`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            val body = mapOf("amount" to 300_000, "partyName" to "Cty ABC")
            val moved = call(folioTransfer("bk-in", "blank"), owner, body + mapOf("contactName" to " ", "contactPhone" to ""), 201)
            val debt = jdbc.queryForMap("select * from debts where id = ?", moved["payment"]["debtId"].asText())
            assertEquals(listOf(null, null, null), listOf(debt["contact_name"], debt["contact_phone"], debt["contact_email"]))
            assertTrue(call(folioTransfer("bk-in", "blank"), owner, body, 201)["idempotent"].asBoolean())
        }

        @Test fun `known parties are one per name with the latest contact and what they still owe`() {
            val debts = "/api/finance/accommodations/hotel-a/debts"
            val debt = { party: String, total: Int, extra: Map<String, Any> ->
                clock.now = clock.now.plusSeconds(60)
                call(post(debts), owner, mapOf("kind" to "AR", "partyName" to party, "total" to total) + extra, 201)
            }
            val first = debt("Cty ABC", 2_000_000, mapOf("contactName" to "Chị Lan", "contactEmail" to "lan@abc.vn"))
            call(
                post("$debts/${first["id"].asText()}/settlements").header("Idempotency-Key", "part"),
                owner,
                mapOf("amount" to 500_000, "method" to "BANK_TRANSFER"),
                201,
            )
            debt("CTY abc", 100_000, mapOf("contactPhone" to "0902"))
            debt("cty ABC", 10_000, emptyMap())
            val closed = debt("Đại Phát", 40_000, emptyMap())
            call(
                post("$debts/${closed["id"].asText()}/settlements").header("Idempotency-Key", "all"),
                owner,
                mapOf("amount" to 40_000, "method" to "BANK_TRANSFER"),
                201,
            )
            // The same name typed with combining marks and in other case is the same party; accents still tell parties apart.
            val combining = Normalizer.normalize("ĐẠI PHÁT", Normalizer.Form.NFD)
            debt(combining, 7_000, emptyMap())
            debt("Dai Phat", 3_000, emptyMap())
            val voided = debt("Cty Đã Hủy", 9_000, mapOf("contactPhone" to "0909"))
            call(post("$debts/${voided["id"].asText()}/void"), owner, mapOf("version" to 0), 200)
            debt("cty abc", 1_000, emptyMap()).let {
                call(post("$debts/${it["id"].asText()}/void"), owner, mapOf("version" to 0), 200)
            }
            call(post(debts), owner, mapOf("kind" to "AP", "partyName" to "Cty ABC", "total" to 777), 201)
            call(
                post("/api/finance/accommodations/hotel-b/debts"),
                otherOwner,
                mapOf("kind" to "AR", "partyName" to "Cty ABC", "total" to 999, "contactPhone" to "0999"),
                201,
            )

            val parties = "/api/billing/accommodations/hotel-a/receivable-parties"
            val abc = call(get(parties).param("q", " abc "), owner)["parties"].single()
            assertEquals("cty ABC", abc["name"].asText())
            assertTrue(abc["contactName"].isNull)
            assertEquals("0902", abc["contactPhone"].asText())
            assertTrue(abc["contactEmail"].isNull)
            assertEquals(1_610_000, abc["remaining"].asLong())

            // Accents and case never hide a party from the search, whatever the desk types.
            for (text in listOf("dai", "ĐẠI", "phat")) {
                val found = call(get(parties).param("q", text), owner)["parties"]
                assertEquals(listOf("Dai Phat", combining), found.map { it["name"].asText() })
                assertEquals(listOf(3_000L, 7_000L), found.map { it["remaining"].asLong() })
            }
            assertEquals(0, call(get(parties).param("q", "Hủy"), owner)["parties"].size())

            val all = call(get(parties), owner)["parties"]
            assertEquals(listOf("Dai Phat", combining, "cty ABC"), all.map { it["name"].asText() })
            assertEquals(1, call(get(parties).param("size", "1"), owner)["parties"].size())
            assertEquals("size", call(get(parties).param("size", "0"), owner, expected = 400)["params"]["field"].asText())
            assertEquals("size", call(get(parties).param("size", "101"), owner, expected = 400)["params"]["field"].asText())
            call(get(parties).param("q", "x".repeat(161)), owner, expected = 400).let {
                assertEquals("FINANCE_INVALID_INPUT", it["code"].asText())
                assertEquals("q", it["params"]["field"].asText())
            }

            // One hotel's parties stay its own.
            val foreign = "/api/billing/accommodations/hotel-b/receivable-parties"
            assertEquals(999, call(get(foreign), otherOwner)["parties"].single()["remaining"].asLong())
            call(get(foreign), cashier, expected = 404)
        }

        @Test fun `the transfer permission finds parties and only debt reading shows what they owe`() {
            call(
                post("/api/finance/accommodations/hotel-a/debts"),
                owner,
                mapOf("kind" to "AR", "partyName" to "Cty ABC", "total" to 2_000_000, "contactPhone" to "0901"),
                201,
            )
            staff("desk", listOf("billing.folio.transfer_receivable"))
            staff("accountant", listOf("billing.folio.transfer_receivable", "finance.debt.read"))
            staff("reader", listOf("finance.debt.read"))
            val parties = "/api/billing/accommodations/hotel-a/receivable-parties"

            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val party = call(get(parties).param("q", "abc"), desk)["parties"].single()
            assertEquals("Cty ABC", party["name"].asText())
            assertEquals("0901", party["contactPhone"].asText())
            assertTrue(party.has("remaining") && party["remaining"].isNull)
            call(get("/api/finance/accommodations/hotel-a/debts"), desk, expected = 403)

            val accountant = login("STAFF", "accountant@example.test", "hotel-a")
            assertEquals(2_000_000, call(get(parties), accountant)["parties"].single()["remaining"].asLong())

            // Reading debts alone does not open a step of the transfer, nor does holding folios.
            val reader = login("STAFF", "reader@example.test", "hotel-a")
            assertEquals("BILLING_FORBIDDEN", call(get(parties), reader, expected = 403)["code"].asText())
            call(get(parties), cashier, expected = 403)
            call(get(parties), null, expected = 401)
        }

        @Test fun `picking a known party opens a new debt and leaves the old one as it was`() {
            val old =
                call(
                    post("/api/finance/accommodations/hotel-a/debts"),
                    owner,
                    mapOf("kind" to "AR", "partyName" to "Cty ABC", "total" to 2_000_000, "contactPhone" to "0901"),
                    201,
                )
            replaceRooms.execute(rooms("bk-in", 1_647_000))
            val parties = "/api/billing/accommodations/hotel-a/receivable-parties"
            val known = call(get(parties).param("q", "cty abc"), owner)["parties"].single()
            val moved =
                call(
                    post("$base/bk-in/receivable-transfers").header("Idempotency-Key", "pick"),
                    owner,
                    mapOf("amount" to 1_647_000, "partyName" to known["name"].asText(), "contactPhone" to known["contactPhone"].asText()),
                    201,
                )
            assertEquals(2, count("select count(*) from debts where party_name = 'Cty ABC' and contact_phone = '0901'"))
            assertEquals(2_000_000L, jdbc.queryForObject("select total from debts where id = ?", Long::class.java, old["id"].asText()))
            val opened = moved["payment"]["debtId"].asText()
            assertEquals(1_647_000L, jdbc.queryForObject("select total from debts where id = ?", Long::class.java, opened))
            assertEquals(3_647_000, call(get(parties), owner)["parties"].single()["remaining"].asLong())
        }

        @Test fun `adjustments need an amount a reason and an open folio of a live booking`() {
            val adjustments = "$base/bk-conf/folio/adjustments"
            call(post(adjustments), cashier, mapOf("amount" to 0, "reason" to "x"), 400).let {
                assertEquals("amount", it["params"]["field"].asText())
            }
            call(post(adjustments), cashier, mapOf("amount" to 5_000), 400).let { assertEquals("reason", it["params"]["field"].asText()) }
            replaceRooms.execute(rooms("bk-conf", 100_000))
            val folio = call(post(adjustments), cashier, mapOf("amount" to -5_000, "reason" to "Goodwill"), 201)
            assertEquals(95_000, folio["total"].asLong())
            val line = folio["charges"].single { it["type"].asText() == "ADJUSTMENT" }
            assertEquals("Goodwill", line["description"].asText())
            assertEquals("cashier", line["createdBy"]["id"].asText())
            cancelled("bk-cancel")
            val cancelled = call(post("$base/bk-cancel/folio/adjustments"), cashier, mapOf("amount" to 5_000, "reason" to "x"), 409)
            assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", cancelled["code"].asText())
            closeFolio.execute(CloseFolioCommand("hotel-a", "bk-out"))
            val closed = call(post("$base/bk-out/folio/adjustments"), cashier, mapOf("amount" to 5_000, "reason" to "x"), 409)
            assertEquals("BILLING_FOLIO_CLOSED", closed["code"].asText())
        }

        @Test fun `concurrent adjustment retries create one charge`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            val results =
                race(4) {
                    call(
                        post("$base/bk-in/folio/adjustments").header("Idempotency-Key", "adjust-race"),
                        cashier,
                        mapOf("amount" to -50_000, "reason" to "Goodwill"),
                        null,
                    )
                }
            assertTrue(results.all { it.first == 201 }, results.toString())
            assertTrue(results.all { it.second["total"].asLong() == 250_000L })
            assertEquals(1, count("select count(*) from billing_adjustment_requests"))
        }

        @Test fun `adjustment retries replay one charge and reject changed intent`() {
            replaceRooms.execute(rooms("bk-in", 300_000))
            val body = mapOf("amount" to -50_000, "reason" to "Goodwill")

            fun request() = post("$base/bk-in/folio/adjustments").header("Idempotency-Key", "adjust-once")
            val first = call(request(), cashier, body, 201)
            val repeated = call(request(), cashier, body, 201)
            assertEquals(first["total"], repeated["total"])
            assertEquals(1, repeated["charges"].count { it["type"].asText() == "ADJUSTMENT" })
            val conflict = call(request(), cashier, body + ("amount" to -60_000), 409)
            assertEquals("BILLING_IDEMPOTENCY_CONFLICT", conflict["code"].asText())
        }

        @Test fun `cancellation removes room adjustments and preserves services without a negative folio`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "cancel-paid"), cashier, payment(500_000, "CARD"), 201)
            call(post("$base/bk-cancel/folio/adjustments"), cashier, mapOf("amount" to -500_000, "reason" to "Room discount"), 201)
            postCharge.execute(PostChargeCommand("hotel-a", "bk-cancel", "SERVICE", "SERVICE_ORDER", "laundry", "Laundry", 1, 30_000))
            cancelled("bk-cancel")
            val cancelled = cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", true, "Phí hủy phòng", CLERK))
            // The service stays owed and is paid first; the rest of the money stays as the cancellation's share.
            assertEquals(500_000, cancelled.balance.total)
            assertEquals(0, cancelled.balance.balance)
            val types =
                readLines
                    .execute(FolioQuery("hotel-a", "bk-cancel"))
                    .charges
                    .map { it.type }
                    .toSet()
            assertEquals(setOf("SERVICE", "CANCELLATION_FEE"), types)
            assertEquals("CLOSED", call(get("$base/bk-cancel/folio"), viewer)["status"].asText())
        }

        @Test fun `adjustments reduce at most the room amount and refunds return only what was paid`() {
            val adjustments = post("$base/bk-in/folio/adjustments")

            fun adjust(
                amount: Long,
                status: Int,
            ) = call(adjustments, cashier, mapOf("amount" to amount, "reason" to "Goodwill"), status)
            replaceRooms.execute(rooms("bk-in", 300_000))
            // Reproduces B02: a reduction above the room amount used to fake an overpayment and refund unpaid cash.
            val over = adjust(-400_000, 409)
            assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", over["code"].asText())
            assertEquals(300_000, over["params"]["maxReduction"].asLong())
            adjust(50_000, 201)
            assertEquals(0, adjust(-350_000, 201)["total"].asLong())
            assertEquals(0, adjust(-1, 409)["params"]["maxReduction"].asLong())
            assertEquals(0, call(refund("bk-in", "b02-r1"), cashier, refundBody(1), 409)["params"]["overpayment"].asLong())
            // A shorter stay lowers the room amount after the adjustments; the refund still stops at the money paid.
            call(pay("bk-in", "b02-p1"), cashier, payment(100_000, "CARD"), 201)
            // total = 100k room − 300k adjustments; paid 100k, so the balance shows 300k "overpaid" but only 100k is refundable.
            assertEquals(-300_000, replaceRooms.execute(rooms("bk-in", 100_000)).balance)
            val capped = call(refund("bk-in", "b02-r2"), cashier, refundBody(150_000), 409)
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", capped["code"].asText())
            assertEquals(100_000, capped["params"]["overpayment"].asLong())
            assertEquals(-200_000, call(refund("bk-in", "b02-r3"), cashier, refundBody(100_000), 201)["balance"].asLong())
            assertEquals(0, call(refund("bk-in", "b02-r4"), cashier, refundBody(1), 409)["params"]["overpayment"].asLong())
        }

        @Test fun `service revisions preserve the original local day and post signed VAT deltas on each adjustment day`() {
            // Same UTC date, different hotel dates: service reporting follows local midnight, not UTC or a cash shift.
            clock.now = Instant.parse("2026-09-25T16:59:00Z")
            val command =
                PostChargeCommand(
                    "hotel-a",
                    "bk-in",
                    "SERVICE",
                    "SERVICE_ORDER",
                    "journal-order",
                    "Laundry",
                    1,
                    100_000,
                    fixedVat = CapturedChargeVat(10),
                )
            val original = postCharge.execute(command).charge
            postCharge.execute(command) // Posting the same reference does not append again.
            // The first exempt part is created through UpdateServiceCharge's fallback, not PostCharge.
            updateService.execute(
                UpdateServiceChargeCommand("hotel-a", "bk-in", "journal-order", 20_000, "Exempt service", hasVat = false),
            )
            postCharge.execute(command.copy(accommodationId = "hotel-b", bookingId = "bk-b", refId = "foreign-order"))

            fun lines(
                day: String,
                scope: String = "hotel-a",
            ) = revenueFacts.execute(PostedRevenueFactsQuery(scope, LocalDate.parse(day), LocalDate.parse(day), emptySet())).lines

            fun amounts(day: String) =
                lines(day).filter { it.type == "SERVICE" }.let { rows ->
                    rows.sumOf { it.amount } to rows.sumOf { it.vat }
                }
            assertEquals(120_000L to 10_000L, amounts("2026-09-25"))
            assertEquals(100_000L, lines("2026-09-25", "hotel-b").sumOf { it.amount })
            clock.now = Instant.parse("2026-09-25T17:01:00Z")
            val decrease = UpdateServiceChargeCommand("hotel-a", "bk-in", "journal-order", 60_000)
            val revised = updateService.execute(decrease).charge
            updateService.execute(decrease.copy(description = "Same money, revised note"))
            assertEquals(original.id, revised.id)
            assertEquals(120_000L to 10_000L, amounts("2026-09-25"))
            assertEquals(-40_000L to -4_000L, amounts("2026-09-26"))
            assertEquals(
                3,
                jdbc.queryForObject(
                    "select count(*) from billing_service_revenue_entries where accommodation_id='hotel-a'",
                    Int::class.java,
                ),
            )
            clock.now = Instant.parse("2026-09-26T17:01:00Z")
            updateService.execute(decrease.copy(amount = 0))
            updateService.execute(decrease.copy(amount = 0))
            assertEquals(120_000L to 10_000L, amounts("2026-09-25"))
            assertEquals(-40_000L to -4_000L, amounts("2026-09-26"))
            assertEquals(-60_000L to -6_000L, amounts("2026-09-27"))
            val current = readLines.execute(FolioQuery("hotel-a", "bk-in")).charges.filter { it.type == "SERVICE" }
            assertEquals(2, current.size) // Still one mutable line per VAT part on the guest's folio.
            assertEquals(20_000L, current.sumOf { it.amount })
            assertEquals(
                4,
                jdbc.queryForObject(
                    "select count(*) from billing_service_revenue_entries where accommodation_id='hotel-a'",
                    Int::class.java,
                ),
            )
        }

        @Test fun `system ports keep lines once per ref and totals from the lines`() {
            val folio = openFolio.execute(OpenFolioCommand("hotel-a", "bk-in"))
            assertEquals(folio.folioId, openFolio.execute(OpenFolioCommand("hotel-a", "bk-in")).folioId)
            replaceRooms.execute(rooms("bk-in", 400_000))
            val early = PostChargeCommand("hotel-a", "bk-in", "SURCHARGE", "EARLY_CHECK_IN", "room-1", "Early check-in", 1, 50_000, CLERK)
            assertTrue(postCharge.execute(early).created)
            val repeat = postCharge.execute(early.copy(unitAmount = 99_000))
            assertFalse(repeat.created)
            assertEquals(50_000, repeat.charge.amount)
            val service = PostChargeCommand("hotel-a", "bk-in", "SERVICE", "SERVICE_ORDER", "order-1", "Laundry", 2, 30_000)
            assertEquals(510_000, postCharge.execute(service).balance.total)
            assertEquals(
                "type",
                assertThrows(BillingOperationException::class.java) {
                    postCharge.execute(service.copy(type = "ROOM"))
                }.params["field"],
            )
            // The order changed to three units: the same line, its real quantity and unit price.
            val three = updateService.execute(UpdateServiceChargeCommand("hotel-a", "bk-in", "order-1", 90_000, quantity = 3))
            assertEquals(3, three.charge.quantity)
            assertEquals(30_000, three.charge.unitAmount)
            val cancelled = updateService.execute(UpdateServiceChargeCommand("hotel-a", "bk-in", "order-1", 0))
            assertEquals(0, cancelled.charge.amount)
            assertEquals(450_000, cancelled.balance.total)
            // A booking edit replaces the room lines only.
            assertEquals(750_000, replaceRooms.execute(rooms("bk-in", 700_000)).total)
            assertEquals(750_000, readBalance.execute(FolioQuery("hotel-a", "bk-in")).balance)
            assertEquals(3, readLines.execute(FolioQuery("hotel-a", "bk-in")).charges.size)

            // Check-out's close answers the locked balance and leaves an unsettled folio open, owed or overpaid.
            val due = closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in"))
            assertEquals("OPEN", due.status)
            assertEquals(750_000L, due.balance)
            call(pay("bk-in", "over"), cashier, payment(800_000, "CARD"), 201)
            val overpaid = closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in"))
            assertEquals("OPEN", overpaid.status)
            assertEquals(-50_000L, overpaid.balance)
            call(refund("bk-in", "over-refund"), cashier, refundBody(50_000), 201)
            clock.now = START.plus(Duration.ofHours(2))
            assertEquals("CLOSED", closeFolio.execute(CloseFolioCommand("hotel-a", "bk-in")).status)
            val closed = assertThrows(BillingOperationException::class.java) { replaceRooms.execute(rooms("bk-in", 1)) }
            assertEquals("BILLING_FOLIO_CLOSED", closed.code)
            assertEquals(
                "BILLING_FOLIO_CLOSED",
                assertThrows(BillingOperationException::class.java) {
                    postCharge.execute(service.copy(refId = "order-2"))
                }.code,
            )

            assertThrows(BillingOperationException::class.java) { readBalance.execute(FolioQuery("hotel-b", "bk-in")) }
        }

        @Test fun `cancellation keeps what was paid and closes the folio`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "dep"), cashier, payment(200_000, "CARD"), 201)
            cancelled("bk-cancel")
            val closed = cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", true, "Phí hủy phòng", CLERK))
            assertEquals("CLOSED", closed.balance.status)
            assertEquals(200_000, closed.balance.total)
            assertEquals(0, closed.balance.balance)
            val kept = readLines.execute(FolioQuery("hotel-a", "bk-cancel")).charges.single()
            assertEquals("CANCELLATION_FEE", kept.type)
            assertEquals("bk-cancel-room-0", kept.originReservationId)
        }

        @Test fun `cancelling without keeping the money leaves it for a refund that settles the folio`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "dep"), cashier, payment(200_000, "CARD"), 201)
            cancelled("bk-cancel")
            val nothing = CancelFolioCommand("hotel-a", "bk-cancel", false, "Phí hủy phòng", CLERK)
            val open = cancelFolio.execute(nothing)
            assertEquals("OPEN", open.balance.status)
            assertEquals(0, open.balance.total)
            assertEquals(-200_000, open.balance.balance)
            assertEquals(-200_000, cancelFolio.execute(nothing).balance.balance)
            assertEquals(emptyList<String>(), readLines.execute(FolioQuery("hotel-a", "bk-cancel")).charges.map { it.type })
            // Overpaid after cancellation: nothing is due, so nothing more is collected.
            call(pay("bk-cancel", "late"), cashier, payment(1_000, "CARD"), 409).let {
                assertEquals("BILLING_PAYMENT_NOT_ALLOWED", it["code"].asText())
                assertEquals(-200_000, it["params"]["balance"].asLong())
            }
            val back = call(refund("bk-cancel", "back"), cashier, refundBody(200_000), 201)
            assertEquals(0, back["balance"].asLong())
            assertEquals("CLOSED", call(get("$base/bk-cancel/folio"), viewer)["status"].asText())
        }

        @Test fun `a cancelled booking still owing an older fee collects it up to the balance`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "dep"), cashier, payment(100_000, "CARD"), 201)
            cancelled("bk-cancel")
            cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", false, "Phí hủy phòng", CLERK))
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description," +
                    "quantity,unit_amount,amount,ref_type,ref_id," +
                    "origin_reservation_id,created_at,updated_at) select 'older-fee',accommodation_id,id,'CANCELLATION_FEE','STAY'," +
                    "'Older fee',1,300000,300000,'CANCELLATION','older-fee','bk-cancel-room-0',now(),now() " +
                    "from folios where booking_id='bk-cancel'",
            )
            val over = call(pay("bk-cancel", "fee-over"), cashier, payment(200_001, "CARD"), 409)
            assertEquals("BILLING_PAYMENT_NOT_ALLOWED", over["code"].asText())
            assertEquals("CANCELLED", over["params"]["status"].asText())
            assertEquals(200_000, over["params"]["balance"].asLong())
            val part = call(pay("bk-cancel", "fee-1"), cashier, payment(50_000, "BANK_TRANSFER"), 201)
            assertEquals(150_000, part["balance"].asLong())
            assertEquals("ROOM_PAYMENT", cashGroup(part))
            val rest = call(pay("bk-cancel", "fee-2"), cashier, payment(150_000, "CARD"), 201)
            assertEquals(0, rest["balance"].asLong())
            // Settling a cancelled booking's folio closes it, as a settling refund does.
            assertEquals("CLOSED", call(get("$base/bk-cancel/folio"), viewer)["status"].asText())
            assertEquals("BILLING_FOLIO_CLOSED", call(pay("bk-cancel", "fee-3"), cashier, payment(1, "CARD"), 409)["code"].asText())
            assertEquals(3, count("select count(*) from cash_entries where ref_type='PAYMENT'"))
        }

        @Test fun `a no-show keeping its deposit closes the folio`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "dep"), cashier, payment(200_000, "CARD"), 201)
            noShow("bk-cancel")
            val kept = cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", true, "Phí không đến"))
            assertEquals(0, kept.balance.balance)
            assertEquals("CLOSED", kept.balance.status)
            assertEquals("CLOSED", call(get("$base/bk-cancel/folio"), viewer)["status"].asText())
        }

        @Test fun `a no-show still owing an older fee collects it up to the balance and then closes`() {
            replaceRooms.execute(rooms("bk-cancel", 500_000))
            call(pay("bk-cancel", "dep"), cashier, payment(100_000, "CARD"), 201)
            noShow("bk-cancel")
            cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-cancel", false, "Phí không đến"))
            call(post("$base/bk-cancel/folio/adjustments"), cashier, mapOf("amount" to 300_000, "reason" to "No-show fee"), 201)
            val over = call(pay("bk-cancel", "fee-over"), cashier, payment(200_001, "CARD"), 409)
            assertEquals("BILLING_PAYMENT_NOT_ALLOWED", over["code"].asText())
            assertEquals("NO_SHOW", over["params"]["status"].asText())
            val rest = call(pay("bk-cancel", "fee"), cashier, payment(200_000, "CARD"), 201)
            assertEquals(0, rest["balance"].asLong())
            assertEquals("ROOM_PAYMENT", cashGroup(rest))
            assertEquals("CLOSED", call(get("$base/bk-cancel/folio"), viewer)["status"].asText())
        }

        @Test fun `cancelling an unpaid folio closes it at once`() {
            // Without money on the folio, cancellation closes it at once.
            replaceRooms.execute(rooms("bk-hold", 300_000))
            assertEquals("CLOSED", cancelFolio.execute(CancelFolioCommand("hotel-a", "bk-hold", true, "Phí hủy phòng")).balance.status)
        }

        private fun rooms(
            bookingId: String,
            vararg amounts: Long,
            discount: Long? = null,
        ) = ReplaceRoomChargesCommand(
            "hotel-a",
            bookingId,
            amounts.mapIndexed { index, amount -> RoomChargeLine("$bookingId-room-$index", "Room ${index + 1}", amount) },
            discount?.let { DiscountChargeLine("Voucher", it) },
        )

        private fun holdBooking(id: String) {
            booking(id, "hotel-a", "HOLD")
            val starts = START.minus(Duration.ofHours(1))
            BookedRoomFixtures.room(jdbc, "hotel-a", id, "$id-room-0", "PENDING", starts, START.plus(Duration.ofDays(2)))
            openFolio.execute(OpenFolioCommand("hotel-a", id))
            replaceRooms.execute(rooms(id, 300_000))
        }

        private fun holdState(id: String) =
            jdbc.queryForObject(
                "select status||'|'||(hold_expires_at is null)||'|'||(confirmed_at is null) from bookings where id = ?",
                String::class.java,
                id,
            )

        private fun payFolio(
            bookingId: String,
            key: String,
        ): MockHttpServletRequestBuilder {
            val folio = jdbc.queryForObject("select id from folios where booking_id = ?", String::class.java, bookingId)
            return post("/api/billing/accommodations/hotel-a/folios/$folio/payments").header("Idempotency-Key", key)
        }

        private fun pay(
            bookingId: String,
            key: String,
        ) = post("$base/$bookingId/payments").header("Idempotency-Key", key)

        private fun refund(
            bookingId: String,
            key: String,
        ) = post("$base/$bookingId/refunds").header("Idempotency-Key", key)

        private fun payment(
            amount: Long,
            method: String,
            reference: String? = null,
        ): Map<String, Any> = mapOf("amount" to amount, "method" to method) + listOfNotNull(reference?.let { "reference" to it })

        private fun refundBody(amount: Long) = mapOf("amount" to amount, "method" to "CARD", "reason" to "Overpaid")

        private fun cashGroup(result: JsonNode) = cashRow(result, "group_code")

        private fun cashRow(
            result: JsonNode,
            column: String,
        ): String =
            jdbc.queryForObject(
                "select $column from cash_entries where id = ? and ref_id = ?",
                String::class.java,
                result["payment"]["cashEntryId"].asText(),
                result["payment"]["id"].asText(),
            )!!

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)

        private fun noShow(bookingId: String) {
            jdbc.update("update bookings set status='NO_SHOW', no_show_at=now() where id=?", bookingId)
            jdbc.update("update reservations set status='NO_SHOW' where booking_id=? and status in ('PENDING','IN_HOUSE')", bookingId)
        }

        private fun folioTransfer(
            bookingId: String,
            key: String,
        ): MockHttpServletRequestBuilder {
            val folio = jdbc.queryForObject("select id from folios where booking_id = ?", String::class.java, bookingId)
            return post("/api/billing/accommodations/hotel-a/folios/$folio/receivable-transfers").header("Idempotency-Key", key)
        }

        private fun cancelled(bookingId: String) {
            jdbc.update("update bookings set status='CANCELLED', cancelled_at=now() where id=?", bookingId)
            jdbc.update("update reservations set status='CANCELLED' where booking_id=? and status in ('PENDING','IN_HOUSE')", bookingId)
        }

        private fun booking(
            id: String,
            scope: String,
            status: String,
            source: String = "DIRECT",
        ) {
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,hold_expires_at," +
                    "checked_in_at,checked_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,?,?,?,?,?,?,?,?,?,?,'OWNER','owner',now(),now())",
                id,
                scope,
                id.uppercase(),
                "guest-$scope",
                source,
                status,
                Timestamp.from(START.minus(Duration.ofHours(1))),
                Timestamp.from(START.plus(Duration.ofDays(2))),
                if (status == "HOLD") Timestamp.from(START.plus(Duration.ofHours(1))) else null,
                if (status in setOf("CHECKED_IN", "CHECKED_OUT")) Timestamp.from(START) else null,
                if (status == "CHECKED_OUT") Timestamp.from(START) else null,
            )
        }

        @Test fun `a payment on a HOLD confirms it and keeps the room from both payment routes`() {
            holdBooking("bk-hold-2")
            val routes = listOf(pay("bk-hold", "hold-1") to "bk-hold", payFolio("bk-hold-2", "hold-2") to "bk-hold-2")
            for ((route, booking) in routes) {
                assertEquals("HOLD|false|true", holdState(booking))
                call(route, cashier, payment(50_000, "BANK_TRANSFER"), 201)
                assertEquals("CONFIRMED|true|false", holdState(booking))
                val history = "select count(*) from booking_history where booking_id = '$booking' and action = 'confirmed'"
                assertEquals(1, count(history))
            }

            val replay = call(pay("bk-hold", "hold-1"), cashier, payment(50_000, "BANK_TRANSFER"), 201)
            assertTrue(replay["idempotent"].asBoolean())
            assertEquals(1, count("select count(*) from booking_history where booking_id = 'bk-hold' and action = 'confirmed'"))
            assertEquals(2, count("select count(*) from payments"))
            val manual = call(post("/api/booking/accommodations/hotel-a/bookings/bk-hold/confirm"), owner, null, 409)
            assertEquals("BOOKING_INVALID_STATE", manual["code"].asText())
        }

        @Test fun `a payment on an expired hold is refused and takes no money`() {
            holdBooking("bk-hold-2")
            jdbc.update("update bookings set hold_expires_at = ? where status = 'HOLD'", Timestamp.from(START.minus(Duration.ofMinutes(1))))
            for (route in listOf(pay("bk-hold", "late-1"), payFolio("bk-hold-2", "late-2"))) {
                val refused = call(route, cashier, payment(50_000, "BANK_TRANSFER"), 409)
                assertEquals("BILLING_PAYMENT_NOT_ALLOWED", refused["code"].asText())
                assertEquals("HOLD_EXPIRED", refused["params"]["reason"].asText())
            }
            assertEquals("HOLD|false|true", holdState("bk-hold"))
            assertEquals("HOLD|false|true", holdState("bk-hold-2"))
            assertEquals(0, count("select count(*) from payments"))
            assertEquals(0, count("select count(*) from cash_entries"))
        }

        @Test fun `a payment that fails leaves the hold as it was and a refund never confirms`() {
            call(pay("bk-hold", "no-shift"), cashier, payment(50_000, "CASH"), 409)
            assertEquals("HOLD|false|true", holdState("bk-hold"))
            assertEquals(0, count("select count(*) from booking_history where booking_id = 'bk-hold' and action = 'confirmed'"))
            call(refund("bk-hold", "no-money"), cashier, refundBody(10_000), 409)
            assertEquals("HOLD|false|true", holdState("bk-hold"))
        }

        @Test fun `a cancel racing a payment on a HOLD never deadlocks and the money stays accounted for`() {
            for (round in 1..5) {
                val id = "bk-race-$round"
                holdBooking(id)
                val turn = AtomicInteger()
                val results =
                    race(2) {
                        if (turn.getAndIncrement() == 0) {
                            call(pay(id, "race-$round"), cashier, payment(50_000, "BANK_TRANSFER"), null)
                        } else {
                            val cancel = post("/api/booking/accommodations/hotel-a/bookings/$id/cancel")
                            call(cancel, owner, mapOf("reason" to "Guest asked"), null)
                        }
                    }
                val statuses = results.map { it.first }.sorted()
                assertTrue(statuses == listOf(200, 201) || statuses == listOf(200, 409), results.toString())
                assertEquals("CANCELLED", jdbc.queryForObject("select status from bookings where id = ?", String::class.java, id))
                val paid = results.any { it.first == 201 }
                val rows = count("select count(*) from payments p join folios f on f.id = p.folio_id where f.booking_id = '$id'")
                assertEquals(if (paid) 1 else 0, rows)
            }
        }

        private fun race(
            threads: Int,
            action: () -> JsonNode,
        ): List<Pair<Int, JsonNode>> {
            val pool = Executors.newFixedThreadPool(threads)
            try {
                val ready = CountDownLatch(threads)
                val start = CountDownLatch(1)
                val futures =
                    (1..threads).map {
                        pool.submit(
                            Callable {
                                ready.countDown()
                                start.await()
                                val node = action()
                                node["_status"].asInt() to node
                            },
                        )
                    }
                ready.await(10, TimeUnit.SECONDS)
                start.countDown()
                return futures.map { it.get(30, TimeUnit.SECONDS) }
            } finally {
                pool.shutdownNow()
            }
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
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values (?,'hotel-a',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                    "values (?,'hotel-a',0,now(),now())",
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

        /** [expected] `null` accepts any status and records it under `_status`. */
        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int? = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            if (expected != null) assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            val node = if (response.contentAsString.isBlank()) json.createObjectNode() else json.readTree(response.contentAsString)
            if (expected == null) (node as com.fasterxml.jackson.databind.node.ObjectNode).put("_status", response.status)
            return node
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
