package com.diid.stayflow.finance

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.OpenPayableCommand
import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.command.ReverseOwnedCashEntryCommand
import com.diid.stayflow.finance.application.command.VoidPayableCommand
import com.diid.stayflow.finance.application.port.inbound.OpenPayableUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashHourFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadSupplierPayablesUseCase
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.RemindDueDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidPayableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashFactsQuery
import com.diid.stayflow.finance.application.query.CashHourFactsQuery
import com.diid.stayflow.finance.application.query.SupplierPayablesQuery
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.service.BusinessDays
import com.diid.stayflow.finance.application.service.FinanceScope
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(FinancePostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class FinancePostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val record: RecordCashEntryUseCase,
        private val reverse: ReverseOwnedCashEntryUseCase,
        private val openPayable: OpenPayableUseCase,
        private val voidPayable: VoidPayableUseCase,
        private val cashFacts: ReadCashFactsUseCase,
        private val cashHourFacts: ReadCashHourFactsUseCase,
        private val supplierPayables: ReadSupplierPayablesUseCase,
        private val businessDays: BusinessDays,
        private val financeWork: FinanceUnitOfWork,
        private val remind: RemindDueDebtsUseCase,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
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
            private val OPEN = mapOf("openingCash" to 1_000_000, "note" to "float")
            private val ACTOR = FinanceActorReference("STAFF", "cashier")
            private val FINANCE_PERMISSIONS =
                listOf(
                    "finance.cash_shift.read",
                    "finance.cash_shift.open",
                    "finance.cash_shift.close",
                    "finance.cash_entry.read",
                    "finance.cash_entry.create",
                    "finance.cash_entry.void",
                    "finance.debt.read",
                    "finance.debt.create",
                    "finance.debt.update",
                    "finance.debt.settle",
                )
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        @Test fun `cash summaries reject overflow across groups and inside a database group`() {
            call(entry(base, "huge-one"), owner, cash("OUT", "UTILITY", Long.MAX_VALUE, "BANK_TRANSFER"), 201)
            call(entry(base, "huge-two"), owner, cash("OUT", "OTHER_OUT", Long.MAX_VALUE, "BANK_TRANSFER"), 201)
            val across = call(get("$base/cash-entries/summary"), owner, expected = 409)
            assertEquals("FINANCE_AMOUNT_OVERFLOW", across["code"].asText())
            call(entry(base, "huge-three"), owner, cash("OUT", "UTILITY", 1, "BANK_TRANSFER"), 201)
            val grouped = call(get("$base/cash-entries/summary"), owner, expected = 409)
            assertEquals("FINANCE_AMOUNT_OVERFLOW", grouped["code"].asText())
            assertEquals(3, count("select count(*) from cash_entries"))
        }

        @Test fun `void overflow rolls back the original status and reversal before a valid retry`() {
            call(post("$base/cash-shifts"), cashier, mapOf("openingCash" to Long.MAX_VALUE), 201)
            val paid = call(entry(base, "void-payout"), cashier, cash("OUT", "UTILITY", 1), 201)["id"].asText()
            call(entry(base, "restore-drawer"), cashier, cash("IN", "OTHER_IN", 1), 201)
            val failed = call(post("$base/cash-entries/$paid/void"), owner, mapOf("reason" to "Wrong payout"), 409)
            assertEquals("FINANCE_AMOUNT_OVERFLOW", failed["code"].asText())
            assertEquals("POSTED", jdbc.queryForObject("select status from cash_entries where id=?", String::class.java, paid))
            assertEquals(0, jdbc.queryForObject("select count(*) from cash_entries where void_of_id=?", Int::class.java, paid))
            assertEquals(2, count("select count(*) from cash_entries"))
            assertEquals(Long.MAX_VALUE, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
            call(entry(base, "make-void-room"), cashier, cash("OUT", "UTILITY", 1), 201)
            val retried = call(post("$base/cash-entries/$paid/void"), owner, mapOf("reason" to "Wrong payout"))
            assertEquals("VOID", retried["voided"]["status"].asText())
            assertEquals(1, jdbc.queryForObject("select count(*) from cash_entries where void_of_id=?", Int::class.java, paid))
            assertEquals(Long.MAX_VALUE, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
        }

        @Test fun `concurrent receipts cannot overflow the drawer and the losing key remains reusable`() {
            call(post("$base/cash-shifts"), cashier, mapOf("openingCash" to Long.MAX_VALUE - 1), 201)
            val sequence =
                java.util.concurrent.atomic
                    .AtomicInteger()
            val results =
                race(2) {
                    val key = "near-limit-${sequence.incrementAndGet()}"
                    val response = call(entry(base, key), cashier, cash("IN", "OTHER_IN", 1), null)
                    (response as com.fasterxml.jackson.databind.node.ObjectNode).put("testKey", key)
                }
            assertEquals(listOf(201, 409), results.map { it.first }.sorted())
            val failed = results.single { it.first == 409 }.second
            assertEquals("FINANCE_AMOUNT_OVERFLOW", failed["code"].asText())
            assertEquals(1, count("select count(*) from cash_entries"))
            assertEquals(Long.MAX_VALUE, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
            call(entry(base, "race-make-room"), cashier, cash("OUT", "UTILITY", 1), 201)
            call(entry(base, failed["testKey"].asText()), cashier, cash("IN", "OTHER_IN", 1), 201)
            assertEquals(3, count("select count(*) from cash_entries"))
            assertEquals(Long.MAX_VALUE, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
        }

        @Test fun `cash drawer overflow rejects the write and leaves its idempotency key reusable`() {
            call(post("$base/cash-shifts"), cashier, mapOf("openingCash" to Long.MAX_VALUE), 201)
            val overflow = call(entry(base, "overflow-drawer"), cashier, cash("IN", "OTHER_IN", 1), 409)
            assertEquals("FINANCE_AMOUNT_OVERFLOW", overflow["code"].asText())
            assertEquals(0, count("select count(*) from cash_entries"))
            call(entry(base, "make-room"), cashier, cash("OUT", "UTILITY", 1), 201)
            call(entry(base, "overflow-drawer"), cashier, cash("IN", "OTHER_IN", 1), 201)
            assertEquals(2, count("select count(*) from cash_entries"))
            assertEquals(Long.MAX_VALUE, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun financeTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var cashier: String
        private lateinit var viewer: String
        private val base = "/api/finance/accommodations/hotel-a"

        @Test fun `business day closing rollback and replay preserve one open day and immutable history`() {
            val hotel =
                com.diid.stayflow.finance.domain.model
                    .FinanceAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), true)

            fun scope(at: Instant) =
                FinanceScope(
                    hotel,
                    com.diid.stayflow.finance.domain.model
                        .FinanceActorRef("OWNER", "owner-a"),
                    at,
                )
            val clear =
                com.diid.stayflow.finance.application.service
                    .BusinessDayBlockers(false, false, false, false)
            val first = financeWork.execute { businessDays.current(scope(START)) }
            assertEquals(TODAY, first.date)
            clock.now = START.plusSeconds(86400)
            assertThrows(IllegalStateException::class.java) {
                financeWork.execute {
                    businessDays.close(scope(START.plusSeconds(86400)), TODAY, "Reconciled") { clear }
                    error("Simulate failure after close and next-day insert")
                }
            }
            assertEquals(1, count("select count(*) from finance_business_days where closed_at is null"))
            assertEquals(0, count("select count(*) from finance_business_days where closed_at is not null"))
            val closed =
                financeWork.execute {
                    businessDays.close(scope(START.plusSeconds(86400)), TODAY, "Reconciled") { clear }
                }
            val replay =
                financeWork.execute {
                    businessDays.close(scope(START.plusSeconds(172800)), TODAY, "Reconciled") { error("Replay read mutable checklist") }
                }
            assertEquals(closed, replay)
            assertEquals(2, count("select count(*) from finance_business_days"))
            assertEquals(TODAY.plusDays(1), financeWork.execute { businessDays.current(scope(START.plusSeconds(172800))) }.date)
        }

        @Test fun `business day HTTP checks permissions cutoff native bodyless close and replay`() {
            val currentPath = "$base/business-days/current"
            jdbc.update("delete from authorization_staff_permissions where staff_id='viewer' and permission_code='finance.cash_shift.read'")
            assertEquals(TODAY.toString(), call(get("$base/cash-entries/business-date"), viewer)["businessDate"].asText())
            call(get("$base/cash-shifts/current"), viewer, expected = 403)
            call(get("/api/finance/accommodations/hotel-b/cash-entries/business-date"), owner, expected = 404)
            val preview = call(get(currentPath), owner)
            assertEquals(TODAY.toString(), preview["businessDate"].asText())
            assertEquals(true, preview["native"].asBoolean())
            // The default policy closes the day at 06:00 the next morning in Ho Chi Minh City.
            assertEquals(Instant.parse("2026-09-25T23:00:00Z"), Instant.parse(preview["closableFrom"].asText()))
            assertEquals(false, call(get("/api/finance/accommodations/hotel-ext/business-days/current"), owner)["native"].asBoolean())
            assertEquals(0, count("select count(*) from finance_business_days")) // GET does not initialize accounting state.
            call(get(currentPath), viewer, expected = 403)
            call(get("/api/finance/accommodations/hotel-b/business-days/current"), owner, expected = 404)
            val hotel = FinanceAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), true)
            val first = financeWork.execute { businessDays.current(FinanceScope(hotel, FinanceActorRef("OWNER", "owner-a"), START)) }
            val closePath = "$base/business-days/${first.date}/close"
            assertEquals("FINANCE_BUSINESS_DAY_NOT_DUE", call(post(closePath), owner, expected = 409)["code"].asText())
            clock.now = START.plusSeconds(86400)
            owner = login("OWNER", "owner-a@example.test", null)
            assertEquals(TODAY.toString(), call(get("$base/cash-entries/business-date"), owner)["businessDate"].asText())
            val result =
                call(post(closePath).param("note", "Reconciled").contentType(MediaType.APPLICATION_JSON).content(byteArrayOf(0)), owner)
            assertEquals(TODAY.toString(), result["businessDate"].asText())
            assertEquals("Reconciled", result["note"].asText())
            val again = call(post(closePath).param("note", "Reconciled"), owner)
            assertEquals(result, again)
            assertEquals(TODAY.plusDays(1).toString(), call(get(currentPath), owner)["businessDate"].asText())
            assertEquals(TODAY.plusDays(1).toString(), call(get("$base/cash-entries/business-date"), owner)["businessDate"].asText())
            call(post("/api/finance/accommodations/hotel-ext/business-days/$TODAY/close"), owner, expected = 409)
        }

        @Test fun `business day postings stay in open date and reversals of closed entries use the next date`() {
            policy("hotel-a", "OFF")
            val first = call(entry(base, "day-first"), owner, cash("IN", "OTHER_IN", 100_000, "CARD"), 201)
            assertEquals(TODAY.toString(), first["businessDate"].asText())
            clock.now = START.plusSeconds(86400)
            owner = login("OWNER", "owner-a@example.test", null)
            val late = call(entry(base, "day-late"), owner, cash("IN", "OTHER_IN", 10_000, "CARD"), 201)
            assertEquals(TODAY.toString(), late["businessDate"].asText())
            call(post("$base/business-days/$TODAY/close"), owner)
            val next = call(entry(base, "day-next"), owner, cash("IN", "OTHER_IN", 20_000, "CARD"), 201)
            assertEquals(TODAY.plusDays(1).toString(), next["businessDate"].asText())
            val voided =
                call(post("$base/cash-entries/${first["id"].asText()}/void"), owner, mapOf("reason" to "Correct duplicate receipt"))
            assertEquals(TODAY.toString(), voided["voided"]["businessDate"].asText())
            assertEquals(TODAY.plusDays(1).toString(), voided["reversal"]["businessDate"].asText())
            assertEquals(first["id"].asText(), voided["reversal"]["voidOfId"].asText())
            val priorSummary = call(get("$base/cash-entries/summary?from=$TODAY&to=$TODAY"), owner)
            assertEquals(110_000, priorSummary["totalIn"].asLong(), "A later correction must not erase the closed day's receipts")
            assertEquals(0, priorSummary["totalOut"].asLong())
            val nextDay = TODAY.plusDays(1)
            val nextSummary = call(get("$base/cash-entries/summary?from=$nextDay&to=$nextDay"), owner)
            assertEquals(20_000, nextSummary["totalIn"].asLong())
            assertEquals(100_000, nextSummary["totalOut"].asLong(), "The reversal belongs in the new accounting period")
            assertEquals(-80_000, nextSummary["net"].asLong())
            val retry = call(entry(base, "day-first"), owner, cash("IN", "OTHER_IN", 100_000, "CARD"), 201)
            assertEquals(first["id"].asText(), retry["id"].asText())
            assertEquals(TODAY.toString(), retry["businessDate"].asText()) // Replay never reposts in a different period.
        }

        @Test fun `business day history preserves receipts and cursor paging across a concurrent newer close`() {
            policy("hotel-a", "OFF")
            val daysPath = "$base/business-days"
            assertEquals(0, call(get(daysPath), owner)["items"].size())
            assertEquals(0, count("select count(*) from finance_business_days"))
            call(get(daysPath), viewer, expected = 403)
            call(get("/api/finance/accommodations/hotel-b/business-days"), owner, expected = 404)
            val hotel = FinanceAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), true)
            financeWork.execute { businessDays.current(FinanceScope(hotel, FinanceActorRef("OWNER", "owner-a"), START)) }
            clock.now = START.plusSeconds(86400)
            owner = login("OWNER", "owner-a@example.test", null)
            val first = call(post("$daysPath/$TODAY/close").param("note", "Reconciled day one"), owner)
            assertEquals(first, call(get("$daysPath/$TODAY"), owner))
            call(get("$daysPath/${TODAY.plusDays(1)}"), owner, expected = 404)
            clock.now = START.plusSeconds(172800)
            owner = login("OWNER", "owner-a@example.test", null)
            call(post("$daysPath/${TODAY.plusDays(1)}/close"), owner)
            val page = call(get(daysPath).param("size", "1"), owner)
            assertEquals(TODAY.plusDays(1).toString(), page["items"][0]["businessDate"].asText())
            val cursor = page["nextBefore"].asText()
            clock.now = START.plusSeconds(259200)
            owner = login("OWNER", "owner-a@example.test", null)
            call(post("$daysPath/${TODAY.plusDays(2)}/close"), owner)
            val older = call(get(daysPath).param("before", cursor).param("size", "1"), owner)
            assertEquals(first, older["items"][0])
            assertTrue(older["nextBefore"].isNull)
            for (size in listOf("0", "101")) call(get(daysPath).param("size", size), owner, expected = 400)
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            assertEquals(first, call(get("$daysPath/$TODAY"), owner))
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('viewer','hotel-a','finance.business_day.read')",
            )
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
            assertEquals(first, call(get("$daysPath/$TODAY"), viewer))
            call(post("$daysPath/${TODAY.plusDays(3)}/close"), viewer, expected = 403)
            assertEquals(4, count("select count(*) from finance_business_days"))
        }

        @Test fun `a posting holding the business day guard commits into the day before a waiting close`() =
            raceBusinessDay(
                closeFirst = false,
            )

        @Test fun `a close holding the business day guard moves a waiting posting into the next day`() = raceBusinessDay(closeFirst = true)

        private fun raceBusinessDay(closeFirst: Boolean) {
            policy("hotel-a", "OFF")
            val hotel = FinanceAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), true)

            fun scope() = FinanceScope(hotel, FinanceActorRef("OWNER", "owner-a"), clock.instant())
            val clear =
                com.diid.stayflow.finance.application.service
                    .BusinessDayBlockers(false, false, false, false)
            financeWork.execute { businessDays.current(scope()) }
            clock.now = START.plusSeconds(86400)
            val held = CountDownLatch(1)
            val release = CountDownLatch(1)
            val secondStarted = CountDownLatch(1)
            val workers = Executors.newFixedThreadPool(2)

            fun post() {
                record.execute(
                    RecordCashEntryCommand("hotel-a", "IN", "ROOM_PAYMENT", 100_000, "CARD", "PAYMENT", "race-payment", actor = ACTOR),
                )
            }
            try {
                val first =
                    workers.submit {
                        financeWork.execute {
                            businessDays.current(scope())
                            held.countDown()
                            check(release.await(15, TimeUnit.SECONDS))
                            if (closeFirst) businessDays.close(scope(), TODAY, null) { clear } else post()
                        }
                    }
                assertTrue(held.await(10, TimeUnit.SECONDS))
                val second =
                    workers.submit {
                        financeWork.execute {
                            secondStarted.countDown()
                            if (closeFirst) post() else businessDays.close(scope(), TODAY, null) { clear }
                        }
                    }
                assertTrue(secondStarted.await(10, TimeUnit.SECONDS))
                // Observe an actual PostgreSQL lock wait rather than assuming thread scheduling caused contention.
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
                var waiting = false
                while (System.nanoTime() < deadline && !waiting) {
                    waiting =
                        requireNotNull(
                            count(
                                "select count(*) from pg_locks where locktype='advisory' and not granted and database=(select oid from pg_database where datname=current_database())",
                            ),
                        ) >
                        0
                    if (!waiting) Thread.sleep(20)
                }
                assertTrue(waiting, "The second transaction must wait for the first day's guard")
                assertTrue(!second.isDone)
                release.countDown()
                first.get(15, TimeUnit.SECONDS)
                second.get(15, TimeUnit.SECONDS)
                assertEquals(
                    if (closeFirst) TODAY.plusDays(1) else TODAY,
                    jdbc.queryForObject("select business_date from cash_entries where ref_id='race-payment'", LocalDate::class.java),
                )
                assertEquals(1, count("select count(*) from finance_business_days where closed_at is null"))
                assertEquals(1, count("select count(*) from finance_business_days where closed_at is not null"))
            } finally {
                release.countDown()
                workers.shutdownNow()
                assertTrue(workers.awaitTermination(20, TimeUnit.SECONDS))
            }
        }

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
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
            }
            // Shift scenarios opt in explicitly; the unconfigured hotel default is OFF.
            policy("hotel-a", "DAILY")
            staff("cashier", FINANCE_PERMISSIONS)
            staff("viewer", listOf("finance.cash_shift.read", "finance.cash_entry.read", "finance.debt.read"))
            for ((id, scope, category) in listOf(
                Triple("task-fix", "hotel-a", "maintenance"),
                Triple("task-supplies", "hotel-a", "supplies"),
                Triple("task-foreign", "hotel-b", "maintenance"),
            )) {
                jdbc.update(
                    "insert into requests(id,accommodation_id,category,content,status,origin,created_at,updated_at) " +
                        "values (?,?,?,'Task','broadcasted','manual',now(),now())",
                    id,
                    scope,
                    category,
                )
            }
            for ((id, scope) in listOf("sup-a" to "hotel-a", "sup-b" to "hotel-b")) {
                jdbc.update(
                    "insert into suppliers(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                    id,
                    scope,
                    id,
                    "Supplier $id",
                )
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        @Test fun `finance requires authentication permission and the caller's accommodation`() {
            call(get("$base/cash-shifts/current"), null, expected = 401)
            assertEquals("FINANCE_FORBIDDEN", call(post("$base/cash-shifts"), viewer, OPEN, 403)["code"].asText())
            call(post("$base/cash-entries/x/void"), viewer, mapOf("reason" to "r"), 403)
            call(post("$base/debts"), viewer, mapOf("kind" to "AR", "partyName" to "A", "total" to 1), 403)
            call(get("$base/cash-shifts/current"), viewer)
            // A foreign accommodation is reported as missing, never as someone else's.
            assertEquals("FINANCE_NOT_FOUND", call(get("$base/cash-shifts/current"), otherOwner, expected = 404)["code"].asText())
            call(post("$base/cash-shifts"), otherOwner, OPEN, 404)
            call(get("/api/finance/accommodations/hotel-b/cash-shifts/current"), cashier, expected = 404)
        }

        @Test fun `writes are refused while an external PMS runs the accommodation`() {
            val external = "/api/finance/accommodations/hotel-ext"
            assertEquals("FINANCE_PMS_MODE_EXTERNAL", call(post("$external/cash-shifts"), owner, OPEN, 409)["code"].asText())
            assertEquals(
                "FINANCE_PMS_MODE_EXTERNAL",
                call(entry(external, "k1"), owner, cash("IN", "OTHER_IN", 10_000, "CARD"), 409)["code"].asText(),
            )
            call(get("$external/cash-shifts/current"), owner)
            val failure =
                assertThrows(FinanceOperationException::class.java) {
                    record.execute(RecordCashEntryCommand("hotel-ext", "IN", "ROOM_PAYMENT", 1, "CARD", "PAYMENT", "p-1"))
                }
            assertEquals("FINANCE_PMS_MODE_EXTERNAL", failure.code)
        }

        @Test fun `unconfigured hotel defaults to OFF and collects cash without opening a shift`() {
            jdbc.update("delete from business_policies where accommodation_id='hotel-a' and key='finance.cash_shift_mode'")
            val current = call(get("$base/cash-shifts/current"), cashier)
            assertEquals("OFF", current["mode"].asText())
            assertTrue(current["shift"].isNull)
            val entry = call(entry(base, "default-off"), cashier, cash("IN", "OTHER_IN", 10_000), 201)
            assertTrue(entry["shiftId"].isNull)
        }

        @Test fun `daily shift gates cash and closes with a counted variance`() {
            val current = call(get("$base/cash-shifts/current"), cashier)
            assertEquals("DAILY", current["mode"].asText())
            assertEquals(TODAY.toString(), current["businessDate"].asText())
            assertTrue(current["shift"].isNull)
            assertEquals("FINANCE_SHIFT_REQUIRED", call(entry(base, "k0"), cashier, cash("IN", "OTHER_IN", 10_000), 409)["code"].asText())
            val card = call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 300_000, "CARD"), 201)
            assertTrue(card["shiftId"].isNull)

            val shift = call(post("$base/cash-shifts"), cashier, OPEN, 201)
            assertEquals(1, shift["sequence"].asInt())
            assertEquals("OPEN", shift["status"].asText())
            assertEquals("FINANCE_SHIFT_ALREADY_OPEN", call(post("$base/cash-shifts"), owner, OPEN, 409)["code"].asText())
            val id = shift["id"].asText()
            assertEquals(id, call(entry(base, "k2"), cashier, cash("IN", "OTHER_IN", 200_000), 201)["shiftId"].asText())
            call(entry(base, "k3"), cashier, cash("OUT", "UTILITY", 50_000), 201)
            call(entry(base, "k4"), cashier, cash("IN", "OTHER_IN", 70_000, "BANK_TRANSFER"), 201)

            val live = call(get("$base/cash-shifts/current"), cashier)["shift"]
            assertEquals(1_150_000, live["expectedCash"].asLong())
            assertEquals(200_000, live["cashIn"].asLong())
            assertEquals(50_000, live["cashOut"].asLong())
            assertEquals(3, live["entryCount"].asInt())

            val close = "$base/cash-shifts/$id/close"
            val counted = mapOf("500000" to 2, "100000" to 1)
            val invalid = call(post(close), cashier, mapOf("closeMethod" to "MANUAL", "countedDenominations" to mapOf("300000" to 1)), 400)
            assertEquals("FINANCE_INVALID_DENOMINATION", invalid["code"].asText())
            assertEquals(
                "FINANCE_VARIANCE_NOTE_REQUIRED",
                call(post(close), cashier, mapOf("closeMethod" to "MANUAL", "countedDenominations" to counted), 409)["code"].asText(),
            )
            val closed =
                call(post(close), owner, mapOf("closeMethod" to "MANUAL", "countedDenominations" to counted, "handoverNote" to "short"))
            assertEquals("CLOSED", closed["status"].asText())
            assertEquals(1_150_000, closed["expectedCash"].asLong())
            assertEquals(1_100_000, closed["countedCash"].asLong())
            assertEquals(-50_000, closed["variance"].asLong())
            assertEquals(2, closed["countedDenominations"]["500000"].asInt())
            assertEquals("owner-a", closed["closedBy"]["id"].asText())
            assertEquals("FINANCE_SHIFT_NOT_OPEN", call(post(close), owner, mapOf("closeMethod" to "QUICK_SYSTEM"), 409)["code"].asText())
            assertEquals("FINANCE_DAILY_SHIFT_ALREADY_CLOSED", call(post("$base/cash-shifts"), cashier, OPEN, 409)["code"].asText())

            assertEquals(id, call(get("$base/cash-shifts/$id"), viewer)["id"].asText())
            call(get("/api/finance/accommodations/hotel-b/cash-shifts/$id"), otherOwner, expected = 404)
            val listed = call(get("$base/cash-shifts?status=CLOSED&from=$TODAY&to=$TODAY"), viewer)
            assertEquals(listOf(id), listed["items"].map { it["id"].asText() })
            assertEquals(0, call(get("$base/cash-shifts?status=OPEN"), viewer)["items"].size())
        }

        @Test fun `a shift works past midnight until its business day closes and is overdue after`() {
            val id = call(post("$base/cash-shifts"), cashier, OPEN, 201)["id"].asText()
            // 00:30 on 2026-09-26 in Ho Chi Minh City while UTC is still on the 25th: the night staff keep the shift of
            // the 25th, whose cash day closes at 06:00 by default.
            clock.now = Instant.parse("2026-09-25T17:30:00Z")
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            assertFalse(call(get("$base/cash-shifts/current"), cashier)["shift"]["overdue"].asBoolean())
            assertEquals(id, call(entry(base, "k0"), cashier, cash("IN", "OTHER_IN", 1_000), 201)["shiftId"].asText())
            // A hotel whose business day closes at midnight finds that shift overdue already.
            policy("hotel-a", "DAILY", closesAt = "00:00")
            assertTrue(call(get("$base/cash-shifts/current"), cashier)["shift"]["overdue"].asBoolean())
            policy("hotel-a", "DAILY")
            // 06:00 on the 26th closes the business day of the 25th.
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            assertTrue(call(get("$base/cash-shifts/current"), cashier)["shift"]["overdue"].asBoolean())
            assertEquals("FINANCE_SHIFT_OVERDUE", call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 1_000), 409)["code"].asText())
            assertTrue(call(entry(base, "k2"), cashier, cash("IN", "OTHER_IN", 1_000, "CARD"), 201)["shiftId"].isNull)
            val closed = call(post("$base/cash-shifts/$id/close"), cashier, mapOf("closeMethod" to "QUICK_SYSTEM"))
            assertEquals(0, closed["variance"].asLong())
            assertEquals(TODAY.toString(), closed["businessDate"].asText())
            owner = login("OWNER", "owner-a@example.test", null)
            call(post("$base/business-days/$TODAY/close"), owner)
            val next = call(post("$base/cash-shifts"), cashier, OPEN, 201)
            assertEquals(TODAY.plusDays(1).toString(), next["businessDate"].asText())
        }

        @Test fun `a new handover shift cannot reopen an accounting day whose cash window ended`() {
            policy("hotel-a", "HANDOVER")
            val first = call(post("$base/cash-shifts"), cashier, OPEN, 201)["id"].asText()
            call(
                post("$base/cash-shifts/$first/close"),
                cashier,
                mapOf("closeMethod" to "MANUAL", "countedDenominations" to mapOf("500000" to 2), "handoverNote" to "Close shift"),
            )
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            cashier = login("STAFF", "cashier@example.test", "hotel-a")
            val rejected = call(post("$base/cash-shifts"), cashier, OPEN, 409)
            assertEquals("FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED", rejected["code"].asText())
            assertEquals(TODAY.toString(), rejected["params"]["businessDate"].asText())
            assertEquals(0, count("select count(*) from cash_shifts where status='OPEN'"))
            owner = login("OWNER", "owner-a@example.test", null)
            call(post("$base/business-days/$TODAY/close"), owner)
            val next = call(post("$base/cash-shifts"), cashier, OPEN, 201)
            assertEquals(TODAY.plusDays(1).toString(), next["businessDate"].asText())
            assertFalse(next["overdue"].asBoolean())
        }

        @Test fun `a cash payout never takes more than the open shift's drawer holds`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 200_000), 201)
            val short = call(entry(base, "k2"), cashier, cash("OUT", "UTILITY", 1_200_001), 409)
            assertEquals(
                listOf("FINANCE_SHIFT_CASH_INSUFFICIENT", "1200000"),
                listOf(short["code"], short["params"]["available"]).map { it.asText() },
            )
            // Exactly what the drawer holds may go out; a card payout leaves the drawer alone.
            call(entry(base, "k3"), cashier, cash("OUT", "UTILITY", 1_200_000), 201)
            call(entry(base, "k4"), cashier, cash("OUT", "UTILITY", 50_000, "CARD"), 201)
            assertEquals(0, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
            // A billing refund in cash is refused the same way.
            val refund =
                assertThrows(FinanceOperationException::class.java) {
                    record.execute(RecordCashEntryCommand("hotel-a", "OUT", "REFUND", 1, "CASH", "PAYMENT", "refund-1"))
                }
            assertEquals(listOf("FINANCE_SHIFT_CASH_INSUFFICIENT", 0L), listOf(refund.code, refund.params["available"]))
        }

        @Test fun `handover shifts count cash with a note and number shifts within the day`() {
            policy("hotel-a", "HANDOVER")
            val first = call(post("$base/cash-shifts"), cashier, OPEN, 201)
            val close = "$base/cash-shifts/${first["id"].asText()}/close"
            assertEquals(
                "FINANCE_HANDOVER_MANUAL_CLOSE_REQUIRED",
                call(post(close), cashier, mapOf("closeMethod" to "QUICK_SYSTEM", "handoverNote" to "n"), 409)["code"].asText(),
            )
            val counted = mapOf("500000" to 2)
            val noNote = call(post(close), cashier, mapOf("closeMethod" to "MANUAL", "countedDenominations" to counted), 400)
            assertEquals("handoverNote", noNote["params"]["field"].asText())
            call(post(close), cashier, mapOf("closeMethod" to "MANUAL", "countedDenominations" to counted, "handoverNote" to "to B"))
            assertEquals(2, call(post("$base/cash-shifts"), cashier, OPEN, 201)["sequence"].asInt())
        }

        @Test fun `mode OFF opens no shift and books cash without one`() {
            policy("hotel-a", "OFF")
            assertEquals("FINANCE_SHIFT_MODE_OFF", call(post("$base/cash-shifts"), owner, OPEN, 409)["code"].asText())
            assertTrue(call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 5_000), 201)["shiftId"].isNull)
        }

        @Test fun `an open shift keeps its mode at open and a mode change applies from the next shift`() {
            val daily = call(post("$base/cash-shifts"), cashier, OPEN, 201)["id"].asText()
            // Turned OFF mid-shift: cash still lands in the open shift, so the close balances.
            policy("hotel-a", "OFF")
            assertEquals(daily, call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 200_000), 201)["shiftId"].asText())
            assertEquals(daily, call(entry(base, "k2"), cashier, cash("OUT", "UTILITY", 30_000), 201)["shiftId"].asText())
            val current = call(get("$base/cash-shifts/current"), cashier)
            assertEquals("OFF", current["mode"].asText())
            assertEquals(1_170_000, current["shift"]["expectedCash"].asLong())
            val counted = mapOf("500000" to 2, "100000" to 1, "50000" to 1, "20000" to 1)
            val closed =
                call(
                    post("$base/cash-shifts/$daily/close"),
                    cashier,
                    mapOf(
                        "closeMethod" to "MANUAL",
                        "countedDenominations" to counted,
                    ),
                )
            assertEquals(170_000, closed["cashIn"].asLong() - closed["cashOut"].asLong())
            assertEquals(1_170_000, closed["countedCash"].asLong())
            assertEquals(0, closed["variance"].asLong())
            // The next shift follows OFF: none opens and cash books no shift.
            assertEquals("FINANCE_SHIFT_MODE_OFF", call(post("$base/cash-shifts"), cashier, OPEN, 409)["code"].asText())
            assertTrue(call(entry(base, "k3"), cashier, cash("IN", "OTHER_IN", 5_000), 201)["shiftId"].isNull)

            // Turned ON with no shift open: cash waits for a shift opened under the new mode, which keeps it.
            policy("hotel-a", "HANDOVER")
            assertEquals("FINANCE_SHIFT_REQUIRED", call(entry(base, "k4"), cashier, cash("IN", "OTHER_IN", 5_000), 409)["code"].asText())
            val handover = call(post("$base/cash-shifts"), cashier, OPEN, 201)
            assertEquals("HANDOVER", handover["modeAtOpen"].asText())
            val id = handover["id"].asText()
            policy("hotel-a", "DAILY")
            assertEquals(id, call(entry(base, "k5"), cashier, cash("IN", "OTHER_IN", 100_000), 201)["shiftId"].asText())
            val quickClose = mapOf("closeMethod" to "QUICK_SYSTEM", "handoverNote" to "n")
            val quick = call(post("$base/cash-shifts/$id/close"), cashier, quickClose, 409)
            assertEquals("FINANCE_HANDOVER_MANUAL_CLOSE_REQUIRED", quick["code"].asText())
            val handed =
                call(
                    post("$base/cash-shifts/$id/close"),
                    cashier,
                    mapOf("closeMethod" to "MANUAL", "countedDenominations" to mapOf("100000" to 11), "handoverNote" to "to B"),
                )
            assertEquals(0, handed["variance"].asLong())
        }

        @Test fun `voiding appends a reversal to the current shift and refuses repeats and owned lines`() {
            policy("hotel-a", "HANDOVER")
            val first = call(post("$base/cash-shifts"), cashier, OPEN, 201)["id"].asText()
            val line = call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 40_000), 201)["id"].asText()
            call(
                post("$base/cash-shifts/$first/close"),
                cashier,
                mapOf("closeMethod" to "MANUAL", "countedDenominations" to mapOf("500000" to 2, "20000" to 2), "handoverNote" to "n"),
            )
            val second = call(post("$base/cash-shifts"), cashier, OPEN, 201)["id"].asText()

            val missing = call(post("$base/cash-entries/$line/void"), cashier, mapOf<String, Any>(), 400)
            assertEquals("reason", missing["params"]["field"].asText())
            val voided = call(post("$base/cash-entries/$line/void"), cashier, mapOf("reason" to "typo"))
            assertEquals("VOID", voided["voided"]["status"].asText())
            assertEquals(first, voided["voided"]["shiftId"].asText())
            val reversal = voided["reversal"]
            assertEquals("OUT", reversal["direction"].asText())
            assertEquals(40_000, reversal["amount"].asLong())
            assertEquals(second, reversal["shiftId"].asText())
            assertEquals(line, reversal["voidOfId"].asText())
            assertEquals("CASH_ENTRY_VOID", reversal["refType"].asText())
            assertEquals(
                "FINANCE_ENTRY_ALREADY_VOID",
                call(post("$base/cash-entries/$line/void"), cashier, mapOf("reason" to "again"), 409)["code"].asText(),
            )
            assertEquals(
                "FINANCE_ENTRY_ALREADY_VOID",
                call(post("$base/cash-entries/${reversal["id"].asText()}/void"), cashier, mapOf("reason" to "x"), 409)["code"].asText(),
            )
            assertEquals(960_000, call(get("$base/cash-shifts/current"), cashier)["shift"]["expectedCash"].asLong())
            // A same-date void belongs to the later shift; each shift's summary retains its own cash movement.
            val firstSummary = call(get("$base/cash-entries/summary?shiftId=$first"), cashier)
            val secondSummary = call(get("$base/cash-entries/summary?shiftId=$second"), cashier)
            assertEquals(40_000, firstSummary["totalIn"].asLong())
            assertEquals(0, firstSummary["totalOut"].asLong())
            assertEquals(0, secondSummary["totalIn"].asLong())
            assertEquals(40_000, secondSummary["totalOut"].asLong())
            val combinedSummary = call(get("$base/cash-entries/summary"), cashier)
            assertEquals(0, combinedSummary["net"].asLong())

            val payment =
                record.execute(
                    RecordCashEntryCommand("hotel-a", "IN", "ROOM_PAYMENT", 90_000, "CASH", "PAYMENT", "pay-1", actor = ACTOR),
                )
            assertEquals(second, payment.shiftId)
            assertEquals(
                "FINANCE_ENTRY_OWNED",
                call(post("$base/cash-entries/${payment.entryId}/void"), owner, mapOf("reason" to "x"), 409)["code"].asText(),
            )
            val reversed = reverse.execute(ReverseOwnedCashEntryCommand("hotel-a", "PAYMENT", "pay-1", "refund", ACTOR))
            assertEquals(payment.entryId, reversed.voidedEntryId)
            assertEquals(second, reversed.shiftId)
            call(post("/api/finance/accommodations/hotel-b/cash-entries/$line/void"), otherOwner, mapOf("reason" to "x"), 404)
        }

        @Test fun `idempotency keys replay one cash line and reject a different body`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            val body = cash("IN", "OTHER_IN", 25_000, note = "tip")
            val created = call(entry(base, "same"), cashier, body, 201)
            val replay = call(entry(base, "same"), cashier, body, 201)
            assertEquals(created["id"].asText(), replay["id"].asText())
            assertEquals(1, count("select count(*) from cash_entries where idempotency_key='same'"))
            assertEquals(
                "FINANCE_IDEMPOTENCY_CONFLICT",
                call(entry(base, "same"), cashier, cash("IN", "OTHER_IN", 26_000, note = "tip"), 409)["code"].asText(),
            )
            val missing = call(post("$base/cash-entries"), cashier, body, 400)
            assertEquals("Idempotency-Key", missing["params"]["field"].asText())
            val unknown = call(entry(base, "k2"), cashier, body + ("extra" to 1), 400)
            assertEquals("extra", unknown["params"]["field"].asText())
            val fraction = call(entry(base, "k3"), cashier, body + ("amount" to 1.5), 400)
            assertEquals("amount", fraction["params"]["field"].asText())
            call(entry("/api/finance/accommodations/hotel-b", "same"), otherOwner, cash("IN", "OTHER_IN", 1_000, "CARD"), 201)
        }

        @Test fun `manual lines use only the groups no other flow owns and in their own direction`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            // Decision F1: billing owns ROOM_PAYMENT / DEPOSIT / REFUND, inventory SERVICE, the AP settlement SUPPLIER.
            for ((index, line) in listOf(
                "IN" to "ROOM_PAYMENT",
                "OUT" to "ROOM_PAYMENT",
                "IN" to "DEPOSIT",
                "OUT" to "REFUND",
                "IN" to "SERVICE",
                "OUT" to "SUPPLIER",
            ).withIndex()) {
                val refused = call(entry(base, "owned-$index"), cashier, cash(line.first, line.second, 1_000), 400)
                assertEquals("FINANCE_GROUP_OWNED", refused["code"].asText(), "$line")
                assertEquals("group", refused["params"]["field"].asText())
            }
            for ((index, line) in listOf("OUT" to "OTHER_IN", "IN" to "OTHER_OUT", "IN" to "UTILITY", "IN" to "SALARY").withIndex()) {
                val refused = call(entry(base, "wrong-$index"), cashier, cash(line.first, line.second, 1_000), 400)
                assertEquals("FINANCE_GROUP_DIRECTION_MISMATCH", refused["code"].asText(), "$line")
                assertEquals("direction", refused["params"]["field"].asText())
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from cash_entries", Int::class.java))
            for ((index, line) in listOf("IN" to "OTHER_IN", "OUT" to "OTHER_OUT", "OUT" to "UTILITY", "OUT" to "SALARY").withIndex()) {
                call(entry(base, "manual-$index"), cashier, cash(line.first, line.second, 1_000), 201)
            }
        }

        @Test fun `a maintenance cost references a maintenance task of the same accommodation`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            val cost = call(entry(base, "k1"), cashier, cash("OUT", "OTHER_OUT", 120_000) + ("taskId" to "task-fix"), 201)
            assertEquals("TASK", cost["refType"].asText())
            assertEquals("task-fix", cost["refId"].asText())
            for ((key, body) in listOf(
                "k2" to cash("OUT", "OTHER_OUT", 1_000) + ("taskId" to "task-supplies"),
                "k3" to cash("OUT", "OTHER_OUT", 1_000) + ("taskId" to "task-foreign"),
                "k4" to cash("OUT", "OTHER_OUT", 1_000) + ("taskId" to "task-missing"),
                "k5" to cash("OUT", "UTILITY", 1_000) + ("taskId" to "task-fix"),
            )) {
                assertEquals("taskId", call(entry(base, key), cashier, body, 400)["params"]["field"].asText(), key)
            }
            val voided = call(post("$base/cash-entries/${cost["id"].asText()}/void"), cashier, mapOf("reason" to "wrong task"))
            assertEquals("VOID", voided["voided"]["status"].asText())
        }

        @Test fun `closers on duty are only the working staff who hold the close permission`() {
            val end = clock.now.plusSeconds(3600)
            // Logging in already started every fixture user's work shift; only its planned end is set here.
            jdbc.update(
                "update staff_work_shifts set expected_end_at=? where accommodation_id='hotel-a' and ended_at is null",
                java.sql.Timestamp.from(end),
            )
            val closers = call(get("$base/cash-shifts/closers-on-duty"), viewer)
            assertEquals(listOf("cashier"), closers.map { it["staffId"].asText() }, "the viewer works but cannot close")
            assertEquals(end, java.time.Instant.parse(closers[0]["expectedEndAt"].asText()))
            jdbc.update("update staff_work_shifts set ended_at=? where staff_id='cashier'", java.sql.Timestamp.from(clock.now))
            assertEquals(0, call(get("$base/cash-shifts/closers-on-duty"), viewer).size())
            call(get("$base/cash-shifts/closers-on-duty"), null, expected = 401)
        }

        @Test fun `cash book lists filters and sums lines per business date`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            call(entry(base, "k1"), cashier, cash("IN", "OTHER_IN", 500_000), 201)
            call(entry(base, "k2"), cashier, cash("OUT", "SALARY", 200_000, "BANK_TRANSFER"), 201)
            val voidable = call(entry(base, "k3"), cashier, cash("IN", "OTHER_IN", 30_000), 201)["id"].asText()
            call(post("$base/cash-entries/$voidable/void"), cashier, mapOf("reason" to "dup"))

            val summary = call(get("$base/cash-entries/summary?from=$TODAY&to=$TODAY"), viewer)
            assertEquals(500_000, summary["totalIn"].asLong(), "a voided line and its reversal are left out")
            assertEquals(200_000, summary["totalOut"].asLong())
            assertEquals(300_000, summary["net"].asLong())
            assertTrue(summary["byGroup"].any { it["group"].asText() == "SALARY" && it["amount"].asLong() == 200_000L })
            val methods = summary["byMethod"].map { Triple(it["method"].asText(), it["direction"].asText(), it["amount"].asLong()) }
            assertEquals(
                listOf(Triple("CASH", "IN", 500_000L), Triple("BANK_TRANSFER", "OUT", 200_000L)),
                methods,
                "per-method figures come from the same filtered range as the totals",
            )
            assertEquals(0, call(get("$base/cash-entries/summary?from=${TODAY.plusDays(1)}"), viewer)["totalIn"].asLong())
            val banked = call(get("$base/cash-entries/summary?method=BANK_TRANSFER"), viewer)
            assertEquals(0, banked["totalIn"].asLong())
            assertEquals(200_000, banked["totalOut"].asLong())
            assertEquals(500_000, call(get("$base/cash-entries/summary?direction=IN&group=OTHER_IN"), viewer)["net"].asLong())
            assertEquals(0, call(get("$base/cash-entries/summary?shiftId=none"), viewer)["totalIn"].asLong())
            assertEquals("group", call(get("$base/cash-entries/summary?group=NOPE"), viewer, expected = 400)["params"]["field"].asText())

            assertEquals(4, call(get("$base/cash-entries"), viewer)["items"].size())
            assertEquals(1, call(get("$base/cash-entries?method=BANK_TRANSFER"), viewer)["items"].size())
            assertEquals(2, call(get("$base/cash-entries?direction=OUT"), viewer)["items"].size())
            val paged = call(get("$base/cash-entries?page=0&size=3"), viewer)
            assertEquals(3, paged["items"].size())
            assertTrue(paged["hasNext"].asBoolean())
            assertEquals("group", call(get("$base/cash-entries?group=NOPE"), viewer, expected = 400)["params"]["field"].asText())
            assertEquals("size", call(get("$base/cash-entries?size=101"), viewer, expected = 400)["params"]["field"].asText())
            assertEquals(0, call(get("/api/finance/accommodations/hotel-b/cash-entries"), otherOwner)["items"].size())

            val facts = cashFacts.execute(CashFactsQuery("hotel-a", TODAY, TODAY))
            assertEquals(1_500_000, facts.openShift!!.expectedCash)

            // R6-web-05: at a past instant the open shift is the one open then, even when it closed since.
            val shift = facts.openShift!!.id

            fun openAt(at: Instant) = cashFacts.execute(CashFactsQuery("hotel-a", TODAY, TODAY, openAt = at)).openShift?.id
            assertNull(openAt(START.minusSeconds(1)))
            assertEquals(shift, openAt(START))
            jdbc.update(
                "update cash_shifts set status='CLOSED', closed_at=?, close_method='MANUAL', expected_cash=1500000, closed_by_actor_type=" +
                    "opened_by_actor_type, closed_by_actor_id=opened_by_actor_id, " +
                    "counted_cash=1500000, variance=0 where id=?",
                java.sql.Timestamp.from(START.plusSeconds(3_600)),
                shift,
            )
            assertNull(cashFacts.execute(CashFactsQuery("hotel-a", TODAY, TODAY)).openShift)
            assertEquals(shift, openAt(START.plusSeconds(3_599)))
            assertNull(openAt(START.plusSeconds(3_600)))
        }

        @Test fun `cash facts by hotel hour split the book at the hotel's hour and net a void only inside its own span`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            call(entry(base, "h1"), cashier, cash("IN", "OTHER_IN", 500_000), 201)
            call(entry(base, "h2"), cashier, cash("OUT", "SALARY", 200_000, "BANK_TRANSFER"), 201)
            val sameHour = call(entry(base, "h3"), cashier, cash("IN", "OTHER_IN", 30_000), 201)["id"].asText()
            call(post("$base/cash-entries/$sameHour/void"), cashier, mapOf("reason" to "dup"))
            // A line entered an hour after the start and voided an hour after that: the sessions stay valid, so the
            // entry times are moved in the book itself.
            val later = call(entry(base, "h4"), cashier, cash("IN", "OTHER_IN", 70_000), 201)["id"].asText()
            call(post("$base/cash-entries/$later/void"), cashier, mapOf("reason" to "dup"))
            jdbc.update("update cash_entries set created_at=? where id=?", java.sql.Timestamp.from(START.plusSeconds(3_600)), later)
            jdbc.update("update cash_entries set created_at=? where void_of_id=?", java.sql.Timestamp.from(START.plusSeconds(7_200)), later)

            fun hours(
                from: Instant,
                until: Instant,
            ) = cashHourFacts
                .execute(CashHourFactsQuery("hotel-a", from, until))
                .map { listOf(it.hour, it.direction, it.group, it.method, it.amount, it.entryCount) }

            // The void and its reversal made in one hour cancel; the 10:00 hour keeps the two real lines.
            assertEquals(
                listOf(
                    listOf(START, "IN", "OTHER_IN", "CASH", 500_000L, 1L),
                    listOf(START, "OUT", "SALARY", "BANK_TRANSFER", 200_000L, 1L),
                ),
                hours(START, START.plusSeconds(3_600)),
            )
            // Hour boundaries are half open: a span ending at 10:00 holds nothing of the 10:00 hour.
            assertTrue(hours(START.minusSeconds(3_600), START).isEmpty())
            // Cash moves when the void happens: a span that starts after the original line holds its reversal as money
            // out in the void's hour, and no original.
            assertEquals(
                listOf(listOf(START.plusSeconds(7_200), "OUT", "OTHER_IN", "CASH", 70_000L, 1L)),
                hours(START.plusSeconds(7_200), START.plusSeconds(10_800)),
            )
            // A span holding both the line and its reversal nets them away.
            assertTrue(hours(START, START.plusSeconds(10_800)).none { it[4] == 70_000L })
            assertEquals(
                "until",
                assertThrows(FinanceOperationException::class.java) { hours(START, START.minusSeconds(1)) }.params["field"],
            )
        }

        @Test fun `concurrent debt creation retries create one debt`() {
            val results =
                race(4) {
                    call(post("$base/debts").header("Idempotency-Key", "debt-race"), cashier, debt("AR", 300_000), null)
                }
            assertTrue(results.all { it.first == 201 }, results.toString())
            assertEquals(1, results.map { it.second["id"].asText() }.toSet().size)
            assertEquals(1, count("select count(*) from finance_debt_creation_requests"))
        }

        @Test fun `manual debt creation replays the same intent and rejects key reuse`() {
            fun request() = post("$base/debts").header("Idempotency-Key", "debt-once")
            val body = debt("AR", 300_000)
            val first = call(request(), cashier, body, 201)
            val repeated = call(request(), cashier, body, 201)
            assertEquals(first["id"], repeated["id"])
            assertEquals("FINANCE_IDEMPOTENCY_CONFLICT", call(request(), cashier, debt("AR", 400_000), 409)["code"].asText())
            assertEquals(1, jdbc.queryForObject("select count(*) from finance_debt_creation_requests", Int::class.java))
        }

        @Test fun `a debt keeps its own optional contact which update keeps replaces or clears and supplier edits never rewrite`() {
            val bare = call(post("$base/debts"), cashier, debt("AR", 100_000), 201)
            assertEquals(
                listOf(null, null, null),
                listOf("contactName", "contactPhone", "contactEmail").map {
                    bare[it]
                        .takeUnless { v ->
                            v.isNull
                        }?.asText()
                },
            )

            val contact = mapOf("contactName" to " Chị Lan ", "contactPhone" to " 0905 123 456 ", "contactEmail" to " ketoan@abc.vn ")
            val created = call(post("$base/debts"), cashier, debt("AP", 500_000) + ("supplierId" to "sup-a") + contact, 201)
            assertEquals("Chị Lan", created["contactName"].asText())
            assertEquals("0905 123 456", created["contactPhone"].asText())
            assertEquals("ketoan@abc.vn", created["contactEmail"].asText())
            val id = created["id"].asText()

            // The debt owns its copy: renaming the supplier's contact later does not touch it.
            jdbc.update("update suppliers set name='Renamed',phone='0999',email='other@abc.vn' where id='sup-a'")
            val reread = call(get("$base/debts?kind=AP"), viewer)["items"].single()
            assertEquals("Chị Lan", reread["contactName"].asText())
            assertEquals("0905 123 456", reread["contactPhone"].asText())
            assertEquals("ketoan@abc.vn", reread["contactEmail"].asText())

            // Absent keeps, a value replaces, null or blank clears.
            val kept = call(patch("$base/debts/$id"), cashier, mapOf("version" to 0, "note" to "x"))
            assertEquals(
                listOf("Chị Lan", "0905 123 456", "ketoan@abc.vn"),
                listOf("contactName", "contactPhone", "contactEmail").map {
                    kept[it].asText()
                },
            )
            val phoned = call(patch("$base/debts/$id"), cashier, mapOf("version" to 1, "contactPhone" to "0911 000 111"))
            assertEquals("0911 000 111", phoned["contactPhone"].asText())
            assertEquals("Chị Lan", phoned["contactName"].asText())
            val cleared = call(patch("$base/debts/$id"), cashier, mapOf("version" to 2, "contactName" to null, "contactEmail" to " "))
            assertTrue(cleared["contactName"].isNull)
            assertTrue(cleared["contactEmail"].isNull)
            assertEquals("0911 000 111", cleared["contactPhone"].asText())

            // The audit trail says a contact changed without recording the personal values.
            val details =
                jdbc.queryForList(
                    "select details::text, changes::text from hotel_audit_events where action_code='finance.debt.updated' and target_id=?",
                    id,
                )
            assertEquals(3, details.size)
            assertEquals(2, details.count { it["details"].toString().contains("\"contactChanged\": true") })
            assertTrue(
                details.none {
                    (it["details"].toString() + it["changes"]).contains("0911") ||
                        (it["details"].toString() + it["changes"]).contains("abc.vn")
                },
            )
        }

        @Test fun `an invalid debt contact is refused on the field and creation replays only the same contact`() {
            for ((field, value) in listOf(
                "contactEmail" to "not an address",
                "contactName" to "n".repeat(161),
                "contactPhone" to "9".repeat(41),
            )) {
                assertEquals(field, call(post("$base/debts"), cashier, debt("AR", 1) + (field to value), 400)["params"]["field"].asText())
            }
            val id = call(post("$base/debts"), cashier, debt("AR", 1), 201)["id"].asText()
            assertEquals(
                "contactEmail",
                call(patch("$base/debts/$id"), cashier, mapOf("version" to 0, "contactEmail" to "nope"), 400)["params"]["field"].asText(),
            )
            assertEquals(
                "contactPhone",
                call(
                    patch("$base/debts/$id"),
                    cashier,
                    mapOf("version" to 0, "contactPhone" to "9".repeat(41)),
                    400,
                )["params"]["field"].asText(),
            )
            assertEquals(0, call(get("$base/debts?kind=AR"), viewer)["items"].single { it["id"].asText() == id }["version"].asLong())

            fun request() = post("$base/debts").header("Idempotency-Key", "debt-contact")
            val first = call(request(), cashier, debt("AR", 300_000) + ("contactName" to "Chị Lan"), 201)
            assertEquals(first["id"], call(request(), cashier, debt("AR", 300_000) + ("contactName" to "Chị Lan"), 201)["id"])
            assertEquals(
                "FINANCE_IDEMPOTENCY_CONFLICT",
                call(request(), cashier, debt("AR", 300_000) + ("contactName" to "Anh Minh"), 409)["code"].asText(),
            )
        }

        @Test fun `manual debts are versioned settled with idempotency and voided only when unpaid`() {
            val payable = call(post("$base/debts"), cashier, debt("AP", 1_000_000) + ("supplierId" to "sup-a"), 201)
            assertEquals("CN26-0001", payable["code"].asText())
            assertEquals("OPEN", payable["status"].asText())
            assertEquals(0, payable["version"].asLong())
            val receivable = call(post("$base/debts"), cashier, debt("AR", 300_000), 201)
            assertEquals("CN26-0002", receivable["code"].asText())
            assertEquals(
                "supplierId",
                call(post("$base/debts"), cashier, debt("AR", 1) + ("supplierId" to "sup-a"), 400)["params"]["field"].asText(),
            )
            assertEquals(
                "supplierId",
                call(post("$base/debts"), cashier, debt("AP", 1) + ("supplierId" to "sup-b"), 400)["params"]["field"].asText(),
            )

            val id = payable["id"].asText()
            val stale = call(patch("$base/debts/$id"), cashier, mapOf("version" to 5, "total" to 900_000), 409)
            assertEquals("FINANCE_STALE_VERSION", stale["code"].asText())
            val updated = call(patch("$base/debts/$id"), cashier, mapOf("version" to 0, "total" to 900_000, "note" to "discount"))
            assertEquals(900_000, updated["total"].asLong())
            assertEquals(1, updated["version"].asLong())

            val settle = "$base/debts/$id/settlements"
            assertEquals(
                "FINANCE_SHIFT_REQUIRED",
                call(settlement(settle, "s0"), cashier, mapOf("amount" to 100_000, "method" to "CASH"), 409)["code"].asText(),
            )
            val paid =
                call(
                    settlement(settle, "s1"),
                    cashier,
                    mapOf(
                        "amount" to 400_000,
                        "method" to "BANK_TRANSFER",
                        "reference" to "UNC-1",
                    ),
                    201,
                )
            assertEquals("PARTIAL", paid["debt"]["status"].asText())
            assertEquals(500_000, paid["debt"]["remaining"].asLong())
            val replay =
                call(
                    settlement(settle, "s1"),
                    cashier,
                    mapOf(
                        "amount" to 400_000,
                        "method" to "BANK_TRANSFER",
                        "reference" to "UNC-1",
                    ),
                    201,
                )
            assertEquals(paid["settlement"]["id"].asText(), replay["settlement"]["id"].asText())
            assertEquals(
                "FINANCE_IDEMPOTENCY_CONFLICT",
                call(settlement(settle, "s1"), cashier, mapOf("amount" to 1, "method" to "BANK_TRANSFER"), 409)["code"].asText(),
            )
            val exceeds = call(settlement(settle, "s2"), cashier, mapOf("amount" to 500_001, "method" to "CARD"), 409)
            assertEquals("FINANCE_SETTLE_EXCEEDS_BALANCE", exceeds["code"].asText())
            assertEquals(500_000, exceeds["params"]["remaining"].asLong())
            val below = call(patch("$base/debts/$id"), cashier, mapOf("version" to 2, "total" to 300_000), 409)
            assertEquals("FINANCE_DEBT_TOTAL_BELOW_SETTLED", below["code"].asText())
            assertEquals("FINANCE_DEBT_HAS_SETTLEMENT", call(post("$base/debts/$id/void"), cashier, null, 409)["code"].asText())

            val cashLine = paid["settlement"]["cashEntryId"].asText()
            val line = call(get("$base/cash-entries?group=SUPPLIER"), viewer)["items"].single()
            assertEquals(cashLine, line["id"].asText())
            assertEquals("OUT", line["direction"].asText())
            assertEquals("DEBT_SETTLEMENT", line["refType"].asText())
            assertEquals("CN26-0001 · UNC-1", line["note"].asText())
            assertEquals(
                "FINANCE_ENTRY_OWNED",
                call(post("$base/cash-entries/$cashLine/void"), owner, mapOf("reason" to "x"), 409)["code"].asText(),
            )

            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            val settled = call(settlement(settle, "s3"), cashier, mapOf("amount" to 500_000, "method" to "CASH"), 201)
            assertEquals("SETTLED", settled["debt"]["status"].asText())
            assertEquals(500_000, call(get("$base/cash-shifts/current"), cashier)["shift"]["cashOut"].asLong())

            val arId = receivable["id"].asText()
            assertEquals(
                "FINANCE_STALE_VERSION",
                call(post("$base/debts/$arId/void"), cashier, mapOf("version" to 9), 409)["code"].asText(),
            )
            assertEquals("VOID", call(post("$base/debts/$arId/void"), cashier, mapOf("version" to 0))["status"].asText())
            assertEquals(
                "FINANCE_CONFLICT",
                call(
                    settlement("$base/debts/$arId/settlements", "s4"),
                    cashier,
                    mapOf(
                        "amount" to 1,
                        "method" to "CARD",
                    ),
                    409,
                )["code"].asText(),
            )
            call(post("/api/finance/accommodations/hotel-b/debts/$arId/void"), otherOwner, null, 404)

            assertEquals(1, call(get("$base/debts?kind=AP&status=SETTLED"), viewer)["items"].size())
            assertEquals(1, call(get("$base/debts?status=VOID"), viewer)["items"].size())
        }

        @Test fun `debt summary groups the unpaid balance by kind and aging bucket`() {
            call(post("$base/debts"), cashier, debt("AR", 100_000) + ("dueDate" to TODAY.minusDays(10).toString()), 201)
            call(post("$base/debts"), cashier, debt("AR", 200_000) + ("dueDate" to TODAY.minusDays(45).toString()), 201)
            call(post("$base/debts"), cashier, debt("AR", 400_000) + ("dueDate" to TODAY.minusDays(120).toString()), 201)
            call(post("$base/debts"), cashier, debt("AR", 800_000) + ("dueDate" to TODAY.plusDays(5).toString()), 201)
            call(post("$base/debts"), cashier, debt("AP", 50_000), 201)
            val summary = call(get("$base/debts/summary"), viewer)
            assertEquals(TODAY.toString(), summary["asOf"].asText())
            val ar = summary["items"].single { it["kind"].asText() == "AR" }
            assertEquals(1_500_000, ar["totalRemaining"].asLong())
            assertEquals(800_000, ar["buckets"]["current"].asLong())
            assertEquals(100_000, ar["buckets"]["1-30"].asLong())
            assertEquals(200_000, ar["buckets"]["31-60"].asLong())
            assertEquals(0, ar["buckets"]["61-90"].asLong())
            assertEquals(400_000, ar["buckets"]["90+"].asLong())
            assertEquals(50_000, summary["items"].single { it["kind"].asText() == "AP" }["totalRemaining"].asLong())
            val listed = call(get("$base/debts?kind=AR"), viewer)["items"]
            assertEquals(setOf("current", "1-30", "31-60", "90+"), listed.map { it["agingBucket"].asText() }.toSet())
        }

        @Test fun `document payables open once follow their document and feed supplier balances`() {
            val opened =
                openPayable.execute(
                    OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", "doc-1", 600_000, "Supplier A", actor = ACTOR),
                )
            assertTrue(opened.code.startsWith("CN26-"))
            val again =
                assertThrows(FinanceOperationException::class.java) {
                    openPayable.execute(OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", "doc-1", 1, "Supplier A"))
                }
            assertEquals("FINANCE_CONFLICT", again.code)
            assertEquals(600_000, supplierPayables.execute(SupplierPayablesQuery("hotel-a", setOf("sup-a"))).single().payable)

            val patched = call(patch("$base/debts/${opened.debtId}"), owner, mapOf("version" to 0, "total" to 1), 409)
            assertEquals("FINANCE_CONFLICT", patched["code"].asText())
            call(post("$base/debts/${opened.debtId}/void"), owner, null, 409)

            call(settlement("$base/debts/${opened.debtId}/settlements", "p1"), owner, mapOf("amount" to 100_000, "method" to "CARD"), 201)
            assertEquals(500_000, supplierPayables.execute(SupplierPayablesQuery("hotel-a", setOf("sup-a"))).single().payable)
            val blocked =
                assertThrows(FinanceOperationException::class.java) {
                    voidPayable.execute(VoidPayableCommand("hotel-a", "INVENTORY_DOCUMENT", "doc-1"))
                }
            assertEquals("FINANCE_DEBT_HAS_SETTLEMENT", blocked.code)

            val unpaid = openPayable.execute(OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", "doc-2", 70_000, "Supplier A"))
            assertEquals(unpaid.debtId, voidPayable.execute(VoidPayableCommand("hotel-a", "INVENTORY_DOCUMENT", "doc-2")).debtId)
            assertNull(voidPayable.execute(VoidPayableCommand("hotel-a", "INVENTORY_DOCUMENT", "doc-2")).debtId)
            val reopened = openPayable.execute(OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", "doc-2", 80_000, "Supplier A"))
            assertNotEquals(unpaid.debtId, reopened.debtId)
            assertEquals(580_000, supplierPayables.execute(SupplierPayablesQuery("hotel-a", setOf("sup-a"))).single().payable)
            assertEquals(0, supplierPayables.execute(SupplierPayablesQuery("hotel-b", setOf("sup-a"))).sumOf { it.payable })
        }

        @Test fun `a supplier payable is announced the day before it is due and once overdue, to the owner and debt settlers only`() {
            staff("auditor", listOf("finance.debt.read"))
            staff("gone", listOf("finance.debt.settle"))
            jdbc.update("update accommodation_staffs set is_active=false where id='gone'")
            val due = TODAY.plusDays(2)
            val opened =
                openPayable
                    .execute(
                        OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", "doc-1", 600_000, "Supplier A", due, actor = ACTOR),
                    ).debtId

            // Two days before the due date nothing is owed yet.
            assertEquals(0, remind.execute())
            assertEquals(0, count("select count(*) from owner_notifications where kind='DEBT_DUE'"))

            clock.now = START.plusSeconds(86400)
            assertEquals(1, remind.execute())
            val soon = "debt-due:$opened:DUE_SOON:$due"
            assertEquals(
                listOf(soon),
                jdbc.queryForList("select event_id from owner_notifications where kind='DEBT_DUE'", String::class.java),
            )
            assertEquals(
                listOf("cashier"),
                jdbc.queryForList("select staff_id from notifications where kind='DEBT_DUE' order by staff_id", String::class.java),
            )
            val params = jdbc.queryForObject("select params::text from owner_notifications where kind='DEBT_DUE'", String::class.java)!!
            assertEquals("DUE_SOON", json.readTree(params)["stage"].asText())
            assertEquals(600_000, json.readTree(params)["remaining"].asLong())
            assertEquals("Supplier A", json.readTree(params)["partyName"].asText())
            assertEquals(due.toString(), json.readTree(params)["dueDate"].asText())

            // A restart, a later tick or a second node announces nothing twice.
            assertEquals(0, remind.execute())
            clock.now = START.plusSeconds(86400 + 3600)
            owner = login("OWNER", "owner-a@example.test", null)
            assertEquals(0, remind.execute())
            assertEquals(1, count("select count(*) from owner_notifications where kind='DEBT_DUE'"))

            // Part paid, the overdue reminder carries what is still owed.
            call(settlement("$base/debts/$opened/settlements", "ap-part"), owner, mapOf("amount" to 100_000, "method" to "CARD"), 201)
            clock.now = START.plusSeconds(3 * 86400)
            assertEquals(1, remind.execute())
            assertEquals(0, remind.execute())
            val late =
                jdbc.queryForObject(
                    "select params::text from owner_notifications where event_id like '%:OVERDUE:%'",
                    String::class.java,
                )!!
            assertEquals("OVERDUE", json.readTree(late)["stage"].asText())
            assertEquals(500_000, json.readTree(late)["remaining"].asLong())
            assertEquals(2, count("select count(*) from owner_notifications where kind='DEBT_DUE'"))
            assertEquals(2, count("select count(*) from notifications where kind='DEBT_DUE' and staff_id='cashier'"))
            assertEquals(0, count("select count(*) from notifications where kind='DEBT_DUE' and staff_id in ('viewer','auditor','gone')"))
        }

        @Test fun `a payable reminder follows the due date and skips what is paid, void, not a payable or without a hotel`() {
            val today = TODAY.plusDays(1)
            clock.now = START.plusSeconds(86400)
            owner = login("OWNER", "owner-a@example.test", null)
            cashier = login("STAFF", "cashier@example.test", "hotel-a")

            fun payable(
                source: String,
                dueDate: LocalDate?,
            ) = openPayable
                .execute(
                    OpenPayableCommand("hotel-a", "sup-a", "INVENTORY_DOCUMENT", source, 100_000, "Supplier A", dueDate),
                ).debtId

            val moved = payable("moved", today.plusDays(1))
            val paid = payable("paid", today)
            val voided = payable("voided", today)
            payable("no-date", null)
            call(settlement("$base/debts/$paid/settlements", "ap-paid"), owner, mapOf("amount" to 100_000, "method" to "CARD"), 201)
            voidPayable.execute(VoidPayableCommand("hotel-a", "INVENTORY_DOCUMENT", "voided"))
            // A receivable is never reminded, however late.
            call(post("$base/debts"), cashier, debt("AR", 50_000) + ("dueDate" to TODAY.minusDays(30).toString()), 201)
            assertEquals(1, remind.execute())
            assertEquals(listOf("debt-due:$moved:DUE_SOON:${today.plusDays(1)}"), reminded())

            // Moving the due date announces the new one once.
            call(patch("$base/debts/$moved"), owner, mapOf("version" to 0, "dueDate" to today.toString()))
            assertEquals(1, remind.execute())
            assertEquals(0, remind.execute())
            assertEquals(2, reminded().size)
            assertTrue(reminded().contains("debt-due:$moved:DUE_SOON:$today"))
            assertNotEquals(voided, moved)

            // A hotel that no longer exists has nobody to hear it; its payable is closed out, not rescanned.
            val orphan = payable("orphan", today.minusDays(5))
            jdbc.update("update accommodations set deleted_at=now() where id='hotel-a'")
            assertEquals(0, remind.execute())
            assertEquals(
                orphan,
                jdbc.queryForObject("select id from debts where overdue_reminded_for is not null and id=?", String::class.java, orphan),
            )
            assertEquals(0, remind.execute())
            assertEquals(2, reminded().size)
        }

        @Test fun `concurrent opens leave exactly one open shift`() {
            val results = race(8) { call(post("$base/cash-shifts"), cashier, OPEN, null) }
            assertEquals(1, results.count { it.first == 201 }, results.toString())
            assertTrue(
                results.filter { it.first != 201 }.all {
                    it.first == 409 &&
                        it.second["code"].asText() == "FINANCE_SHIFT_ALREADY_OPEN"
                },
                results.toString(),
            )
            assertEquals(1, count("select count(*) from cash_shifts where accommodation_id='hotel-a' and status='OPEN'"))
        }

        @Test fun `concurrent retries of one idempotency key store one line`() {
            call(post("$base/cash-shifts"), cashier, OPEN, 201)
            val body = cash("IN", "OTHER_IN", 10_000)
            val results = race(6) { call(entry(base, "race"), cashier, body, null) }
            assertTrue(results.all { it.first == 201 }, results.toString())
            assertEquals(1, results.map { it.second["id"].asText() }.toSet().size)
            assertEquals(1, count("select count(*) from cash_entries where idempotency_key='race'"))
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

        private fun policy(
            scope: String,
            mode: String,
            closesAt: String = "06:00",
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,?,'finance.cash_shift_mode',cast(? as jsonb),now(),now()) on conflict(accommodation_id,key) " +
                    "do update set value=excluded.value,updated_at=now()",
                "cash-$scope",
                scope,
                "{\"mode\":\"$mode\",\"businessDayClosesAt\":\"$closesAt\"}",
            )
        }

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)

        private fun reminded() =
            jdbc.queryForList(
                "select event_id from owner_notifications where kind='DEBT_DUE' order by created_at, event_id",
                String::class.java,
            )

        private fun entry(
            scope: String,
            key: String,
        ) = post("$scope/cash-entries").header("Idempotency-Key", key)

        private fun settlement(
            path: String,
            key: String,
        ) = post(path).header("Idempotency-Key", key)

        private fun cash(
            direction: String,
            group: String,
            amount: Long,
            method: String = "CASH",
            note: String? = null,
        ): Map<String, Any> =
            mapOf("direction" to direction, "group" to group, "amount" to amount, "method" to method) +
                listOfNotNull(note?.let { "note" to it })

        private fun debt(
            kind: String,
            total: Long,
        ): Map<String, Any> = mapOf("kind" to kind, "partyName" to "Party $kind", "total" to total)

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
