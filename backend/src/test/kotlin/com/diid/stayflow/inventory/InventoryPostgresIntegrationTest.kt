package com.diid.stayflow.inventory

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.booking.BookedRoomFixtures
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceSalesFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(InventoryPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class InventoryPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val openFolio: OpenFolioUseCase,
        private val postCharge: PostChargeUseCase,
        private val stockFacts: ReadStockFactsUseCase,
        private val salesFacts: ReadServiceSalesFactsUseCase,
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
            private val KEEPER_PERMISSIONS =
                listOf(
                    "inventory.supplier.read",
                    "inventory.supplier.manage",
                    "inventory.item.read",
                    "inventory.item.manage",
                    "inventory.document.read",
                    "inventory.document.create",
                    "inventory.document.post",
                    "inventory.document.void",
                )
            private val TRANSFER = mapOf("mode" to "PAID", "method" to "BANK_TRANSFER")
            private val LATER = mapOf("mode" to "LATER")
            private val CLERK_PERMISSIONS =
                listOf(
                    "inventory.item.read",
                    "inventory.service_order.read",
                    "inventory.service_order.create",
                    "inventory.service_order.update",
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
            fun inventoryTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var keeper: String
        private lateinit var clerk: String
        private lateinit var viewer: String
        private val base = "/api/inventory/accommodations/hotel-a"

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
            booking("bk-in", "hotel-a", "CHECKED_IN")
            booking("bk-conf", "hotel-a", "CONFIRMED")
            booking("bk-b", "hotel-b", "CHECKED_IN")
            for (scope in listOf("hotel-a", "hotel-b")) BookedRoomFixtures.catalog(jdbc, scope)
            bookedRoom("hotel-a", "bk-in", "IN_HOUSE")
            bookedRoom("hotel-a", "bk-conf", "PENDING")
            bookedRoom("hotel-b", "bk-b", "IN_HOUSE")
            openFolio.execute(OpenFolioCommand("hotel-a", "bk-in"))
            openFolio.execute(OpenFolioCommand("hotel-a", "bk-conf"))
            BookedRoomFixtures.link(jdbc, "hotel-a", "bk-in", "bk-in-room")
            BookedRoomFixtures.link(jdbc, "hotel-a", "bk-conf", "bk-conf-room")
            staff("keeper", KEEPER_PERMISSIONS)
            staff("clerk", CLERK_PERMISSIONS)
            staff("viewer", listOf("inventory.item.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            keeper = login("STAFF", "keeper@example.test", "hotel-a")
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        @Test fun `inventory requires authentication permission and the caller's accommodation`() {
            call(get("$base/items"), null, expected = 401)
            val forbidden = call(post("$base/items"), viewer, item("Cola", "GOODS"), 403)
            assertEquals("INVENTORY_FORBIDDEN", forbidden["code"].asText())
            call(get("$base/suppliers"), viewer, expected = 403)
            call(get("$base/documents"), clerk, expected = 403)
            call(get("$base/service-orders/guest-cash").param("reservationId", "stay"), null, expected = 401)
            call(get("$base/service-orders/guest-cash").param("reservationId", "stay"), viewer, expected = 403)
            call(get("$base/service-orders/guest-cash").param("reservationId", "stay"), otherOwner, expected = 404)
            call(
                get("/api/inventory/accommodations/hotel-b/service-orders/guest-cash").param("reservationId", "stay"),
                clerk,
                expected = 404,
            )
            call(post("$base/documents"), clerk, receipt("x", 1), 403)
            val cola = call(post("$base/items"), keeper, item("Cola", "GOODS"), 201)
            assertEquals("MH26-0001", cola["code"].asText())
            assertEquals(1, call(get("$base/items"), viewer)["items"].size())
            // A foreign accommodation is reported as missing, never as someone else's.
            assertEquals("INVENTORY_NOT_FOUND", call(get("$base/items"), otherOwner, expected = 404)["code"].asText())
            call(get("/api/inventory/accommodations/hotel-b/items"), keeper, expected = 404)
            call(post("/api/inventory/accommodations/hotel-b/items"), keeper, item("Beer", "GOODS"), 404)
            // Records of one accommodation never resolve under another.
            val beer = call(post("/api/inventory/accommodations/hotel-b/items"), otherOwner, item("Beer", "GOODS"), 201)
            assertEquals("MH26-0001", beer["code"].asText())
            call(get("$base/items/${beer["id"].asText()}"), owner, expected = 404)
            call(post("$base/documents"), owner, receipt(beer["id"].asText(), 1), 404)
            val order = mapOf("type" to "FNB", "bookingId" to "bk-b", "items" to listOf(line(cola["id"].asText(), 1)))
            call(post("$base/service-orders"), clerk, order, 404)
            assertEquals(1, call(get("$base/items"), owner)["items"].size())
            assertEquals(0, count("select count(*) from inventory_documents"))
        }

        @Test fun `writes need StayFlow as the accommodation's PMS`() {
            val ext = "/api/inventory/accommodations/hotel-ext"
            assertEquals(0, call(get("$ext/items"), owner)["items"].size())
            val failure = call(post("$ext/items"), owner, item("Cola", "GOODS"), 409)
            assertEquals("INVENTORY_PMS_MODE_EXTERNAL", failure["code"].asText())
            call(post("$ext/suppliers"), owner, mapOf("name" to "Supplier"), 409)
            // No receipt, and so no money, is recorded for an accommodation whose PMS is another system.
            assertEquals(
                "INVENTORY_PMS_MODE_EXTERNAL",
                call(post("$ext/documents"), owner, receipt("x", 1, unitCost = 5_000, payment = TRANSFER), 409)["code"].asText(),
            )
            assertEquals(0, count("select count(*) from inventory_documents"))
            assertEquals(0, count("select count(*) from cash_entries"))
            call(post("$ext/service-orders"), owner, mapOf("type" to "FNB", "customerName" to "A", "items" to emptyList<Any>()), 409)
            assertEquals(0, count("select count(*) from catalog_items"))
        }

        @Test fun `suppliers and items keep codes and strict input`() {
            val supplier =
                call(post("$base/suppliers"), keeper, mapOf("name" to " Nhà cung cấp A ", "phone" to "0900", "email" to "a@b.vn"), 201)
            assertEquals("NCC26-0001", supplier["code"].asText())
            assertEquals("Nhà cung cấp A", supplier["name"].asText())
            assertEquals(0, supplier["payable"].asLong())
            assertTrue(supplier["isActive"].asBoolean())
            val id = supplier["id"].asText()
            val patched = call(patch("$base/suppliers/$id"), keeper, mapOf("phone" to null, "isActive" to false))
            assertTrue(patched["phone"].isNull)
            assertEquals("a@b.vn", patched["email"].asText())
            assertFalse(patched["isActive"].asBoolean())
            assertEquals(0, call(get("$base/suppliers?active=true"), keeper)["items"].size())
            assertEquals(1, call(get("$base/suppliers?q=cung"), keeper)["items"].size())
            call(post("$base/suppliers"), keeper, mapOf("name" to "B", "email" to "nope"), 400).let {
                assertEquals("email", it["params"]["field"].asText())
            }
            call(post("$base/suppliers"), keeper, mapOf("name" to "B", "fax" to "1"), 400).let {
                assertEquals("fax", it["params"]["field"].asText())
            }
            assertEquals("NCC26-0002", call(post("$base/suppliers"), keeper, mapOf("name" to "B"), 201)["code"].asText())

            val spa = call(post("$base/items"), keeper, item("Spa", "SERVICE", price = 300_000), 201)
            assertEquals("lần", spa["unit"].asText())
            assertFalse(spa["low"].asBoolean())
            val cola = call(post("$base/items"), keeper, item("Cola", "GOODS", lowThreshold = 3), 201)
            assertEquals(0, cola["stock"].asInt())
            assertTrue(cola["low"].asBoolean())
            call(
                post("$base/items"),
                keeper,
                item("Tea", "GOODS", price = 1.5),
                400,
            ).let { assertEquals("price", it["params"]["field"].asText()) }
            call(post("$base/items"), keeper, item("Tea", "FOOD"), 400).let { assertEquals("type", it["params"]["field"].asText()) }
            call(post("$base/items"), keeper, item("Tea", "GOODS") + ("stock" to 5), 400).let {
                assertEquals("stock", it["params"]["field"].asText())
            }
            val updated = call(patch("$base/items/${cola["id"].asText()}"), keeper, mapOf("price" to 25_000, "group" to "MINIBAR"))
            assertEquals(25_000, updated["price"].asLong())
            assertEquals("MINIBAR", updated["group"].asText())
            assertEquals("chai", updated["unit"].asText())
            // Goods always state a unit; a service without one gets the default.
            for (blank in listOf("", "   ")) {
                call(post("$base/items"), keeper, item("Tea", "GOODS") + ("unit" to blank), 400).let {
                    assertEquals("INVENTORY_INVALID_INPUT", it["code"].asText())
                    assertEquals("unit", it["params"]["field"].asText())
                }
                call(patch("$base/items/${cola["id"].asText()}"), keeper, mapOf("unit" to blank), 400).let {
                    assertEquals("unit", it["params"]["field"].asText())
                }
            }
            call(
                post("$base/items"),
                keeper,
                item("Tea", "GOODS") - "unit",
                400,
            ).let { assertEquals("unit", it["params"]["field"].asText()) }
            assertEquals("lần", call(patch("$base/items/${spa["id"].asText()}"), keeper, mapOf("unit" to " "))["unit"].asText())
            assertEquals("chai", call(get("$base/items/${cola["id"].asText()}"), viewer)["unit"].asText())
            // A goods row saved with the old default word keeps working when it is edited, with or without resending it.
            jdbc.update("update catalog_items set unit = 'lần' where id = ?", cola["id"].asText())
            assertEquals("lần", call(patch("$base/items/${cola["id"].asText()}"), keeper, mapOf("price" to 26_000))["unit"].asText())
            assertEquals("lần", call(patch("$base/items/${cola["id"].asText()}"), keeper, mapOf("unit" to "lần"))["unit"].asText())
            assertEquals("lon", call(patch("$base/items/${cola["id"].asText()}"), keeper, mapOf("unit" to "lon"))["unit"].asText())
            assertEquals(listOf("Cola"), call(get("$base/items?low=true"), viewer)["items"].map { it["name"].asText() })
            assertEquals(listOf("Spa"), call(get("$base/items?type=SERVICE"), viewer)["items"].map { it["name"].asText() })
            call(get("$base/items?size=101"), viewer, expected = 400)
        }

        @Test fun `posting and voiding documents move stock through the ledger`() {
            val cola = goods("Cola")
            val spa = call(post("$base/items"), keeper, item("Spa", "SERVICE"), 201)["id"].asText()
            assertEquals(
                "INVENTORY_ITEM_NOT_GOODS",
                call(post("$base/documents"), keeper, receipt(spa, 1), 409)["code"].asText(),
            )
            val receipt = call(post("$base/documents"), keeper, receipt(cola, 10, unitCost = 8_000, payment = TRANSFER), 201)
            assertEquals("PN26-0001", receipt["code"].asText())
            assertEquals("DRAFT", receipt["status"].asText())
            assertEquals(TODAY.toString(), receipt["documentDate"].asText())
            assertEquals(80_000, receipt["total"].asLong())
            val edited = call(patch("$base/documents/${receipt["id"].asText()}"), keeper, mapOf("lines" to listOf(line(cola, 12, 8_000))))
            assertEquals(96_000, edited["total"].asLong())
            assertEquals(0, stock(cola))
            val posted = call(post("$base/documents/${receipt["id"].asText()}/post"), keeper)
            assertEquals("POSTED", posted["status"].asText())
            assertEquals("STAFF", posted["postedBy"]["type"].asText())
            assertEquals(12, stock(cola))
            assertEquals(
                "INVENTORY_DOCUMENT_NOT_DRAFT",
                call(post("$base/documents/${receipt["id"].asText()}/post"), keeper, expected = 409)["code"].asText(),
            )
            call(patch("$base/documents/${receipt["id"].asText()}"), keeper, mapOf("note" to "late"), 409)

            val issue = call(post("$base/documents"), keeper, document("OUT", line(cola, 13)), 201)
            val short = call(post("$base/documents/${issue["id"].asText()}/post"), keeper, expected = 409)
            assertEquals("INVENTORY_STOCK_NEGATIVE", short["code"].asText())
            assertEquals(12, short["params"]["stock"].asInt())
            assertEquals(12, stock(cola))
            assertEquals("DRAFT", call(get("$base/documents/${issue["id"].asText()}"), keeper)["status"].asText())

            val adjust = call(post("$base/documents"), keeper, document("ADJUST", line(cola, -2)), 201)
            assertEquals("PK26-0001", adjust["code"].asText())
            clock.now = START.plusSeconds(60)
            call(post("$base/documents/${adjust["id"].asText()}/post"), keeper)
            assertEquals(10, stock(cola))
            val count = call(post("$base/documents"), keeper, document("STOCKTAKE", line(cola, 7)), 201)
            assertEquals("PK26-0002", count["code"].asText())
            clock.now = START.plusSeconds(120)
            call(post("$base/documents/${count["id"].asText()}/post"), keeper)
            assertEquals(7, stock(cola))
            val movements = call(get("$base/movements?itemId=$cola"), keeper)["items"]
            assertEquals(listOf(12, -2, -3), movements.map { it["qtyDelta"].asInt() }.reversed())
            assertTrue(movements.all { it["stockAfter"].asInt() == it["stockBefore"].asInt() + it["qtyDelta"].asInt() })

            // Voiding the receipt would take 12 out of 7: refused, nothing changes.
            val blocked = call(post("$base/documents/${receipt["id"].asText()}/void"), keeper, mapOf("reason" to "Wrong"), 409)
            assertEquals("INVENTORY_STOCK_NEGATIVE_ON_VOID", blocked["code"].asText())
            assertEquals(7, stock(cola))
            call(post("$base/documents/${count["id"].asText()}/void"), keeper, mapOf<String, Any>(), 400).let {
                assertEquals("reason", it["params"]["field"].asText())
            }
            clock.now = START.plusSeconds(180)
            val undone = call(post("$base/documents/${count["id"].asText()}/void"), keeper, mapOf("reason" to "Recount"))
            assertEquals("VOID", undone["status"].asText())
            assertEquals(10, stock(cola))
            val voidMoves = call(get("$base/movements?documentId=${count["id"].asText()}"), keeper)["items"]
            assertEquals(listOf("DOCUMENT_VOID", "DOCUMENT"), voidMoves.map { it["source"].asText() })
            assertEquals(
                "VOID",
                call(post("$base/documents/${issue["id"].asText()}/void"), keeper, mapOf("reason" to "No"))["status"].asText(),
            )
            call(post("$base/documents/${issue["id"].asText()}/void"), keeper, mapOf("reason" to "No"), 409)
            assertEquals(2, call(get("$base/documents?status=VOID"), keeper)["items"].size())
        }

        @Test fun `an adjustment posts and voids as a whole whatever order its lines and movements come back in`() {
            val gin = goods("Gin")
            val adjust = call(post("$base/documents"), keeper, document("ADJUST", line(gin, 5), line(gin, -3)), 201)["id"].asText()
            // Lines share one created_at; force the −3 line to be read first, as an unlucky id order would.
            jdbc.update(
                "update inventory_document_lines set created_at = created_at - interval '1 second' where document_id=? and qty<0",
                adjust,
            )
            call(post("$base/documents/$adjust/post"), keeper)
            assertEquals(2, stock(gin))
            val moves = call(get("$base/movements?documentId=$adjust"), keeper)["items"]
            // The +5 lands first: 0 → 5, then the −3: 5 → 2.
            assertEquals(
                setOf(listOf(0, 5, 5), listOf(5, -3, 2)),
                moves.map { listOf(it["stockBefore"].asInt(), it["qtyDelta"].asInt(), it["stockAfter"].asInt()) }.toSet(),
            )

            // Force the +5 movement to be read first: reversing it before the −3 would dip below zero.
            jdbc.update(
                "update inventory_movements set created_at = created_at - interval '1 second' where source_id=? and qty_delta>0",
                adjust,
            )
            clock.now = START.plusSeconds(60)
            assertEquals("VOID", call(post("$base/documents/$adjust/void"), keeper, mapOf("reason" to "Wrong count"))["status"].asText())
            assertEquals(0, stock(gin))

            // A document whose net result really goes below zero still fails, and nothing moves.
            val short = call(post("$base/documents"), keeper, document("ADJUST", line(gin, 5), line(gin, -6)), 201)["id"].asText()
            val refused = call(post("$base/documents/$short/post"), keeper, expected = 409)
            assertEquals("INVENTORY_STOCK_NEGATIVE", refused["code"].asText())
            assertEquals(0, stock(gin))
            assertEquals("DRAFT", call(get("$base/documents/$short"), keeper)["status"].asText())
        }

        @Test fun `a posted receipt opens its payable and a void takes it back until it is settled`() {
            val cola = goods("Cola")
            val supplier = call(post("$base/suppliers"), keeper, mapOf("name" to "Beverages Co"), 201)["id"].asText()
            call(post("$base/documents"), keeper, receipt(cola, 1, unitCost = 5_000, payment = LATER), 400).let {
                assertEquals("supplierId", it["params"]["field"].asText())
            }
            val first = postReceipt(cola, supplier, 10, 5_000, dueDate = "2026-10-25")
            val debt = jdbc.queryForMap("select * from debts where source_type='INVENTORY_DOCUMENT' and source_id=?", first)
            assertEquals("AP", debt["kind"])
            assertEquals(50_000L, debt["total"])
            assertEquals(supplier, debt["supplier_id"])
            assertEquals("Beverages Co", debt["party_name"])
            assertEquals("2026-10-25", debt["due_date"].toString())
            assertEquals(50_000, call(get("$base/suppliers/$supplier"), keeper)["payable"].asLong())
            call(post("$base/documents/$first/void"), keeper, mapOf("reason" to "Returned"))
            assertEquals("VOID", jdbc.queryForObject("select status from debts where id=?", String::class.java, debt["id"]))
            assertEquals(0, call(get("$base/suppliers/$supplier"), keeper)["payable"].asLong())
            assertEquals(0, stock(cola))

            val second = postReceipt(cola, supplier, 4, 10_000)
            val debtId = jdbc.queryForObject("select id from debts where source_id=? and status<>'VOID'", String::class.java, second)
            call(
                post("/api/finance/accommodations/hotel-a/debts/$debtId/settlements").header("Idempotency-Key", "ap-1"),
                owner,
                mapOf("amount" to 10_000, "method" to "BANK_TRANSFER"),
                201,
            )
            val settled = call(post("$base/documents/$second/void"), keeper, mapOf("reason" to "Returned"), 409)
            assertEquals("INVENTORY_DOCUMENT_HAS_SETTLED_DEBT", settled["code"].asText())
            assertEquals("POSTED", call(get("$base/documents/$second"), keeper)["status"].asText())
            assertEquals(4, stock(cola))
            assertEquals(30_000, call(get("$base/suppliers/$supplier"), keeper)["payable"].asLong())
        }

        @Test fun `a receipt with money says how it was paid and a draft may wait`() {
            val cola = goods("Cola")
            val supplier = call(post("$base/suppliers"), keeper, mapOf("name" to "Beverages Co"), 201)["id"].asText()
            val draft = call(post("$base/documents"), keeper, receipt(cola, 4, unitCost = 5_000) + ("supplierId" to supplier), 201)
            assertTrue(draft["payment"].isNull)
            val id = draft["id"].asText()

            // Posting with money and no choice names the field and leaves the draft alone.
            val unchosen = call(post("$base/documents/$id/post"), keeper, expected = 400)
            assertEquals("payment", unchosen["params"]["field"].asText())
            assertEquals("DRAFT", call(get("$base/documents/$id"), keeper)["status"].asText())
            assertEquals(0, stock(cola))

            // The two choices are exclusive in what they carry.
            call(patch("$base/documents/$id"), keeper, mapOf("payment" to mapOf("mode" to "PAID")), 400).let {
                assertEquals("payment.method", it["params"]["field"].asText())
            }
            call(
                patch("$base/documents/$id"),
                keeper,
                mapOf("payment" to mapOf("mode" to "PAID", "method" to "CASH", "dueDate" to "2026-10-02")),
                400,
            ).let { assertEquals("payment.dueDate", it["params"]["field"].asText()) }
            call(patch("$base/documents/$id"), keeper, mapOf("payment" to mapOf("mode" to "LATER", "method" to "CASH")), 400).let {
                assertEquals("payment.method", it["params"]["field"].asText())
            }
            call(patch("$base/documents/$id"), keeper, mapOf("payment" to mapOf("mode" to "SOON")), 400).let {
                assertEquals("payment.mode", it["params"]["field"].asText())
            }
            val later = call(patch("$base/documents/$id"), keeper, mapOf("payment" to mapOf("mode" to "LATER", "dueDate" to "2026-10-02")))
            assertEquals("LATER", later["payment"]["mode"].asText())
            assertEquals("2026-10-02", later["payment"]["dueDate"].asText())
            assertTrue(later["payment"]["method"].isNull)
            val paid = call(patch("$base/documents/$id"), keeper, mapOf("payment" to TRANSFER))
            assertEquals("BANK_TRANSFER", paid["payment"]["method"].asText())
            assertTrue(paid["payment"]["dueDate"].isNull)
            // Absent keeps the choice; null clears it.
            assertEquals("PAID", call(patch("$base/documents/$id"), keeper, mapOf("note" to "kept"))["payment"]["mode"].asText())
            assertTrue(call(patch("$base/documents/$id"), keeper, mapOf("payment" to null))["payment"].isNull)

            // A payment is for a receipt with money from a supplier it can be owed to.
            call(post("$base/documents"), keeper, receipt(cola, 4, unitCost = 0, payment = TRANSFER), 400).let {
                assertEquals("payment", it["params"]["field"].asText())
            }
            call(post("$base/documents"), keeper, document("OUT", line(cola, 1)) + ("payment" to TRANSFER), 400)
            call(post("$base/documents"), keeper, document("ADJUST", line(cola, 1)) + ("payment" to TRANSFER), 400)
            call(post("$base/documents"), keeper, receipt(cola, 4, unitCost = 5_000, payment = LATER), 400).let {
                assertEquals("supplierId", it["params"]["field"].asText())
            }
            // Dropping the money from a draft that has a choice is refused rather than keeping a payment for nothing.
            call(patch("$base/documents/$id"), keeper, mapOf("payment" to LATER))
            call(patch("$base/documents/$id"), keeper, mapOf("lines" to listOf(line(cola, 4, 0))), 400).let {
                assertEquals("payment", it["params"]["field"].asText())
            }

            // A free receipt needs no choice and records no money at all.
            val free = call(post("$base/documents"), keeper, receipt(cola, 4), 201)["id"].asText()
            call(post("$base/documents/$free/post"), keeper)
            assertEquals(4, stock(cola))
            assertEquals(0, count("select count(*) from cash_entries"))
            assertEquals(0, count("select count(*) from debts"))
            // So are stock-outs and corrections.
            val out = call(post("$base/documents"), keeper, document("OUT", line(cola, 1)), 201)["id"].asText()
            call(post("$base/documents/$out/post"), keeper)
            assertEquals(0, count("select count(*) from cash_entries"))
        }

        @Test fun `a receipt paid in cash needs an open shift and the cash in the drawer, and a void takes the line back`() {
            val cola = goods("Cola")
            val cash = mapOf("mode" to "PAID", "method" to "CASH")
            val big = call(post("$base/documents"), keeper, receipt(cola, 10, unitCost = 5_000, payment = cash), 201)["id"].asText()

            // Only inventory.document.post: the keeper holds no finance permission at all.
            val noShift = call(post("$base/documents/$big/post"), keeper, expected = 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", noShift["code"].asText())
            assertDraftUntouched(big, cola)

            val shift =
                call(
                    post("/api/finance/accommodations/hotel-a/cash-shifts"),
                    clerk,
                    mapOf("openingCash" to 20_000),
                    201,
                )["id"].asText()
            val short = call(post("$base/documents/$big/post"), keeper, expected = 409)
            assertEquals("FINANCE_SHIFT_CASH_INSUFFICIENT", short["code"].asText())
            assertDraftUntouched(big, cola)

            val small = call(post("$base/documents"), keeper, receipt(cola, 2, unitCost = 5_000, payment = cash), 201)
            val smallId = small["id"].asText()
            val posted = call(post("$base/documents/$smallId/post"), keeper)
            assertEquals("POSTED", posted["status"].asText())
            assertEquals("CASH", posted["payment"]["method"].asText())
            assertEquals(2, stock(cola))
            val entry = jdbc.queryForMap("select * from cash_entries where ref_type='INVENTORY_DOCUMENT' and ref_id=?", smallId)
            assertEquals("OUT", entry["direction"])
            assertEquals("SUPPLIER", entry["group_code"])
            assertEquals(10_000L, entry["amount"])
            assertEquals("CASH", entry["method"])
            assertEquals("POSTED", entry["status"])
            assertEquals(shift, entry["cash_shift_id"])
            assertEquals(small["code"].asText(), entry["note"])
            assertEquals(0, count("select count(*) from debts"))
            // The line belongs to its receipt: the cash book refuses a manual void.
            call(post("/api/finance/accommodations/hotel-a/cash-entries/${entry["id"]}/void"), owner, mapOf("reason" to "Typo"), 409)

            call(post("$base/documents/$smallId/void"), keeper, mapOf("reason" to "Wrong supplier"))
            assertEquals(0, stock(cola))
            assertEquals("VOID", jdbc.queryForObject("select status from cash_entries where id=?", String::class.java, entry["id"]))
            val reversal = jdbc.queryForMap("select * from cash_entries where void_of_id=?", entry["id"])
            assertEquals("IN", reversal["direction"])
            assertEquals(10_000L, reversal["amount"])
        }

        @Test fun `a receipt paid by transfer or with the cash shift off is never blocked`() {
            val cola = goods("Cola")
            val transfer = call(post("$base/documents"), keeper, receipt(cola, 2, unitCost = 5_000, payment = TRANSFER), 201)["id"].asText()
            call(post("$base/documents/$transfer/post"), keeper)
            val line = jdbc.queryForMap("select * from cash_entries where ref_id=?", transfer)
            assertEquals("BANK_TRANSFER", line["method"])
            assertEquals(10_000L, line["amount"])
            assertEquals(null, line["cash_shift_id"])

            jdbc.update(
                "update business_policies set value=cast(? as jsonb) where id='cash-daily'",
                """{"mode":"OFF","businessDayClosesAt":"06:00"}""",
            )
            val cash = mapOf("mode" to "PAID", "method" to "CASH")
            val untracked = call(post("$base/documents"), keeper, receipt(cola, 3, unitCost = 5_000, payment = cash), 201)["id"].asText()
            call(post("$base/documents/$untracked/post"), keeper)
            assertEquals(5, stock(cola))
            assertEquals(null, jdbc.queryForMap("select * from cash_entries where ref_id=?", untracked)["cash_shift_id"])
            call(post("$base/documents/$untracked/void"), keeper, mapOf("reason" to "Returned"))
            assertEquals(2, stock(cola))
            assertEquals("VOID", jdbc.queryForObject("select status from cash_entries where ref_id=?", String::class.java, untracked))
            assertEquals(
                1,
                count("select count(*) from cash_entries where void_of_id=(select id from cash_entries where ref_id='$untracked')"),
            )
        }

        @Test fun `voiding a receipt paid in cash needs an open shift like any cash reversal and leaves it posted otherwise`() {
            val cola = goods("Cola")
            val shift =
                call(
                    post("/api/finance/accommodations/hotel-a/cash-shifts"),
                    clerk,
                    mapOf("openingCash" to 100_000),
                    201,
                )["id"].asText()
            val cash = mapOf("mode" to "PAID", "method" to "CASH")
            val id = call(post("$base/documents"), keeper, receipt(cola, 2, unitCost = 5_000, payment = cash), 201)["id"].asText()
            call(post("$base/documents/$id/post"), keeper)
            call(post("/api/finance/accommodations/hotel-a/cash-shifts/$shift/close"), owner, mapOf("closeMethod" to "QUICK_SYSTEM"))

            val refused = call(post("$base/documents/$id/void"), keeper, mapOf("reason" to "Returned"), 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", refused["code"].asText())
            assertEquals("POSTED", call(get("$base/documents/$id"), keeper)["status"].asText())
            assertEquals(2, stock(cola))
            assertEquals(0, count("select count(*) from cash_entries where void_of_id is not null"))
        }

        @Test fun `stocktake refuses intervening movements even net zero and only explicit recount refreshes baseline`() {
            val cola = goods("Counted cola", stock = 10)
            val draft = call(post("$base/documents"), keeper, document("STOCKTAKE", line(cola, 10)), 201)["id"].asText()
            val issue = call(post("$base/documents"), keeper, document("OUT", line(cola, 2)), 201)["id"].asText()
            call(post("$base/documents/$issue/post"), keeper)

            fun refused() {
                val error = call(post("$base/documents/$draft/post"), keeper, expected = 409)
                assertEquals("INVENTORY_STOCKTAKE_STALE", error["code"].asText())
                assertEquals(cola, error["params"]["itemId"].asText())
                assertEquals(1, error["params"]["affectedItemCount"].asInt())
                assertEquals("DRAFT", call(get("$base/documents/$draft"), keeper)["status"].asText())
                assertEquals(0, count("select count(*) from inventory_movements where source_id='$draft'"))
            }
            refused()
            assertEquals(8, stock(cola))
            call(patch("$base/documents/$draft"), keeper, mapOf("note" to "Still counting"))
            refused()
            call(patch("$base/documents/$draft"), keeper, mapOf("lines" to listOf(line(cola, 9))))
            refused()
            call(post("$base/documents/$issue/void"), keeper, mapOf("reason" to "Returned"))
            assertEquals(10, stock(cola))
            refused() // Quantity returned to its original value; ledger revision still differs.
            call(patch("$base/documents/$draft"), keeper, mapOf("recounted" to true, "lines" to listOf(line(cola, 10))))
            call(post("$base/documents/$draft/post"), keeper)
            assertEquals(10, stock(cola))
        }

        @Test fun `a served booking order invalidates the stocktake baseline without advancing the clock`() {
            val cola = goods("Reserved cola", stock = 10)
            val draft = call(post("$base/documents"), keeper, document("STOCKTAKE", line(cola, 10)), 201)["id"].asText()
            call(
                post("$base/service-orders").header("Idempotency-Key", "stocktake-sale"),
                clerk,
                mapOf("type" to "FNB", "bookingId" to "bk-in", "serveNow" to true, "items" to listOf(line(cola, 2))),
                201,
            )
            val error = call(post("$base/documents/$draft/post"), keeper, expected = 409)
            assertEquals("INVENTORY_STOCKTAKE_STALE", error["code"].asText())
            assertEquals(8, stock(cola))
        }

        @Test fun `legacy stocktake without snapshot requires recount and unrelated item movements do not invalidate it`() {
            val cola = goods("Legacy cola", stock = 10)
            val other = goods("Other", stock = 3)
            val draft = call(post("$base/documents"), keeper, document("STOCKTAKE", line(cola, 9)), 201)["id"].asText()
            jdbc.update("update inventory_document_lines set stocktake_movement_count=null where document_id=?", draft)
            assertEquals("INVENTORY_STOCKTAKE_STALE", call(post("$base/documents/$draft/post"), keeper, expected = 409)["code"].asText())
            call(patch("$base/documents/$draft"), keeper, mapOf("recounted" to true))
            val issue = call(post("$base/documents"), keeper, document("OUT", line(other, 1)), 201)["id"].asText()
            call(post("$base/documents/$issue/post"), keeper)
            call(post("$base/documents/$draft/post"), keeper)
            assertEquals(9, stock(cola))
            assertEquals(2, stock(other))
        }

        @Test fun `internal items keep their own codes stock and documents apart from the front store`() {
            val internal = "$base/internal-items"
            call(get(internal), null, expected = 401)
            call(post(internal), viewer, internalItem("Khăn tắm"), 403)
            val towel = call(post(internal), keeper, internalItem("Khăn tắm", lowThreshold = 5), 201)
            assertEquals("VT26-0001", towel["code"].asText())
            assertEquals("LINEN", towel["group"].asText())
            assertEquals("cái", towel["unit"].asText())
            assertTrue(towel["low"].asBoolean())
            assertEquals("VT26-0002", call(post(internal), keeper, internalItem("Nước lau sàn", group = "CLEANING"), 201)["code"].asText())
            call(post(internal), keeper, internalItem("Xà phòng") + ("price" to 1_000), 400).let {
                assertEquals("price", it["params"]["field"].asText())
            }
            call(
                post(internal),
                keeper,
                internalItem("Xà phòng") - "unit",
                400,
            ).let { assertEquals("unit", it["params"]["field"].asText()) }
            call(post(internal), keeper, internalItem("Xà phòng", group = "FNB"), 400).let {
                assertEquals("group", it["params"]["field"].asText())
            }
            val towelId = towel["id"].asText()
            call(
                patch("$internal/$towelId"),
                keeper,
                mapOf("stock" to 9),
                400,
            ).let { assertEquals("stock", it["params"]["field"].asText()) }
            // Each store lists only its own items, and FRONT item codes keep their own sequence.
            val cola = goods("Cola")
            assertEquals("MH26-0001", call(get("$base/items/$cola"), viewer)["code"].asText())
            assertEquals(listOf("Cola"), call(get("$base/items"), viewer)["items"].map { it["name"].asText() })
            assertEquals(listOf("VT26-0001", "VT26-0002"), call(get(internal), viewer)["items"].map { it["code"].asText() })
            assertEquals(listOf("Nước lau sàn"), call(get("$internal?group=CLEANING"), viewer)["items"].map { it["name"].asText() })
            call(get("$base/items/$towelId"), viewer, expected = 404)
            call(get("$internal/$cola"), viewer, expected = 404)

            // A document moves items of its own store only.
            val front = call(post("$base/documents"), keeper, receipt(towelId, 1), 404)
            assertEquals("INVENTORY_NOT_FOUND", front["code"].asText())
            call(post("$base/documents"), keeper, receipt(cola, 1) + ("store" to "INTERNAL"), 404)
            call(post("$base/documents"), keeper, receipt(towelId, 1) + ("store" to "BACK"), 400).let {
                assertEquals("store", it["params"]["field"].asText())
            }
            val supplier = call(post("$base/suppliers"), keeper, mapOf("name" to "Linen Co"), 201)["id"].asText()
            val receipt =
                call(
                    post("$base/documents"),
                    keeper,
                    mapOf(
                        "type" to "IN",
                        "store" to "INTERNAL",
                        "supplierId" to supplier,
                        "payment" to LATER,
                        "lines" to listOf(line(towelId, 20, 30_000)),
                    ),
                    201,
                )
            assertEquals("INTERNAL", receipt["store"].asText())
            assertEquals("PN26-0001", receipt["code"].asText())
            val receiptId = receipt["id"].asText()
            call(patch("$base/documents/$receiptId"), keeper, mapOf("lines" to listOf(line(cola, 20, 30_000))), 404)
            call(post("$base/documents/$receiptId/post"), keeper)
            assertEquals(20, internalStock(towelId))
            assertEquals(0, stock(cola))
            assertEquals(600_000, call(get("$base/suppliers/$supplier"), keeper)["payable"].asLong())
            assertFalse(call(get("$internal/$towelId"), viewer)["low"].asBoolean())

            val issue = call(post("$base/documents"), keeper, document("OUT", line(towelId, 21)) + ("store" to "INTERNAL"), 201)
            val issueId = issue["id"].asText()
            val short = call(post("$base/documents/$issueId/post"), keeper, expected = 409)
            assertEquals("INVENTORY_STOCK_NEGATIVE", short["code"].asText())
            call(patch("$base/documents/$issueId"), keeper, mapOf("lines" to listOf(line(towelId, 16))))
            clock.now = START.plusSeconds(60)
            call(post("$base/documents/$issueId/post"), keeper)
            assertEquals(4, internalStock(towelId))
            assertEquals(listOf("Khăn tắm"), call(get("$internal?low=true&group=LINEN"), viewer)["items"].map { it["name"].asText() })

            val moves = call(get("$base/movements?store=INTERNAL"), keeper)["items"]
            assertEquals(listOf(-16, 20), moves.map { it["qtyDelta"].asInt() })
            assertTrue(moves.all { it["store"].asText() == "INTERNAL" && it["itemId"].asText() == towelId })
            assertEquals(2, call(get("$base/movements?itemId=$towelId"), keeper)["items"].size())
            assertEquals(0, call(get("$base/movements?store=FRONT"), keeper)["items"].size())
            assertEquals(
                listOf("INTERNAL", "INTERNAL"),
                call(get("$base/documents?store=INTERNAL"), keeper)["items"].map { it["store"].asText() },
            )
            assertEquals(0, call(get("$base/documents?store=FRONT"), keeper)["items"].size())

            clock.now = START.plusSeconds(120)
            call(post("$base/documents/$issueId/void"), keeper, mapOf("reason" to "Counted wrong"))
            assertEquals(20, internalStock(towelId))
            val voided = call(get("$base/movements?documentId=$issueId"), keeper)["items"]
            assertEquals(listOf("DOCUMENT_VOID", "DOCUMENT"), voided.map { it["source"].asText() })

            // Internal consumables are never sold and stay out of the sales and stock reports.
            val order = mapOf("type" to "FNB", "bookingId" to "bk-in", "items" to listOf(line(towelId, 1)))
            call(post("$base/service-orders"), clerk, order, 404)
            assertTrue(stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.none { it.itemId == towelId })
        }

        @Test fun `served booking orders charge the folio once and follow edits and cancels`() {
            val cola = goods("Cola", stock = 10)
            val spa = call(post("$base/items"), keeper, item("Spa", "SERVICE", price = 300_000), 201)["id"].asText()
            val early = order("bk-conf", line(cola, 2))
            call(post("$base/service-orders/${early["id"].asText()}/status"), clerk, mapOf("status" to "PREPARING"))
            val notInHouse = call(post("$base/service-orders/${early["id"].asText()}/status"), clerk, mapOf("status" to "SERVED"), 409)
            assertEquals("INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE", notInHouse["code"].asText())
            assertEquals("CONFIRMED", notInHouse["params"]["status"].asText())
            assertEquals(10, stock(cola))

            val served = order("bk-in", line(cola, 2), line(spa, 1), serveNow = true)
            val id = served["id"].asText()
            assertEquals("SO26-0002", served["code"].asText())
            assertEquals("SERVED", served["status"].asText())
            // The desk names a booking order's customer from Booking and Guest at read time.
            assertEquals("BK-IN", served["bookingCode"].asText())
            assertEquals("Guest hotel-a", served["guestName"].asText())
            assertTrue(served["customerName"].isNull)
            assertEquals(340_000, served["total"].asLong())
            assertEquals(8, stock(cola))
            assertEquals(listOf(340_000L), serviceCharges(id))
            val folio = call(get("/api/billing/accommodations/hotel-a/bookings/bk-in/folio"), owner)
            assertEquals(340_000, folio["total"].asLong())
            // A replayed status change cannot charge twice; billing keeps one line per order.
            val replay = call(post("$base/service-orders/$id/status"), clerk, mapOf("status" to "SERVED"))
            assertEquals(
                served.deepCopy<ObjectNode>().also { it.remove("items") },
                replay.deepCopy<ObjectNode>().also { it.remove("items") },
            )
            assertEquals(served["items"].sortedBy { it["id"].asText() }, replay["items"].sortedBy { it["id"].asText() })
            assertEquals(8, stock(cola))
            assertEquals(listOf(340_000L), serviceCharges(id))
            assertEquals(1, count("select count(*) from inventory_movements where source='SERVICE_ORDER' and source_id='$id'"))
            postCharge.execute(
                PostChargeCommand("hotel-a", "bk-in", "SERVICE", "SERVICE_ORDER", id, "replay", 1, 999, hasVat = false),
            )
            assertEquals(listOf(340_000L), serviceCharges(id))

            val stale = call(patch("$base/service-orders/$id"), clerk, mapOf("version" to 0, "note" to "x"), 409)
            assertEquals("INVENTORY_STALE_VERSION", stale["code"].asText())
            jdbc.update("update catalog_items set price=99000,has_vat=true,name='Renamed cola' where id=?", cola)
            val edited =
                call(
                    patch("$base/service-orders/$id"),
                    clerk,
                    mapOf(
                        "version" to served["version"].asLong(),
                        "items" to listOf(line(cola, 5)),
                    ),
                )
            assertEquals(100_000, edited["total"].asLong())
            assertEquals(5, stock(cola))
            assertEquals(listOf(100_000L), serviceCharges(id))
            call(post("$base/service-orders/$id/cancel"), clerk, mapOf<String, Any>(), 400)
            call(post("$base/service-orders/$id/cancel"), clerk, mapOf("reason" to "Guest refused"), 400)
            assertEquals(5, stock(cola))
            val cancelled =
                call(
                    post("$base/service-orders/$id/cancel"),
                    clerk,
                    mapOf("reason" to "Guest refused", "stockDisposition" to disposition(cola, returned = 2, consumed = 2, wasted = 1)),
                )
            assertEquals("CANCELLED", cancelled["status"].asText())
            assertEquals(7, stock(cola))
            assertEquals(listOf(0L), serviceCharges(id))
            assertEquals(
                mapOf("returned_qty" to 2, "consumed_qty" to 2, "wasted_qty" to 1),
                jdbc.queryForMap("select returned_qty,consumed_qty,wasted_qty from service_order_stock_adjustments where order_id=?", id),
            )
            val history = call(get("$base/service-orders/$id/stock-adjustments"), clerk)
            assertEquals(1, history.size())
            assertEquals(listOf(2, 2, 1), listOf("returnedQty", "consumedQty", "wastedQty").map { history[0][it].asInt() })
            assertEquals("clerk", history[0]["actor"]["id"].asText())
            call(get("$base/service-orders/$id/stock-adjustments"), otherOwner, expected = 404)
            call(get("/api/inventory/accommodations/hotel-b/service-orders/$id/stock-adjustments"), otherOwner, expected = 404)
            val sources = call(get("$base/movements?itemId=$cola"), keeper)["items"].map { it["source"].asText() }.toSet()
            assertTrue(sources.containsAll(setOf("SERVICE_ORDER", "SERVICE_ORDER_REVERSAL")), sources.toString())
            call(get("$base/service-orders?status=CANCELLED"), clerk)["items"].single().let {
                assertEquals("BK-IN", it["bookingCode"].asText())
                assertEquals("Guest hotel-a", it["guestName"].asText())
            }
            assertEquals(2, call(get("$base/service-orders?bookingId=bk-in"), clerk)["items"].size() + 1)
        }

        @Test fun `a booking order charges its items with VAT and its items without on separate folio lines`() {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('policy-tax.vat','hotel-a','tax.vat',cast(? as jsonb),now(),now())",
                "{\"enabled\":true,\"percent\":8}",
            )
            val cola = goods("Cola", stock = 10)
            assertTrue(call(get("$base/items/$cola"), keeper)["hasVat"].asBoolean())
            val water =
                call(
                    post("$base/items"),
                    keeper,
                    item("Water", "SERVICE", price = 10_000) + ("hasVat" to false),
                    201,
                )["id"].asText()
            val placed = order("bk-in", line(cola, 2), line(water, 1), serveNow = false)
            val id = placed["id"].asText()
            jdbc.update("update business_policies set value='{\"enabled\":true,\"percent\":10}'::jsonb where id='policy-tax.vat'")
            val served = call(post("$base/service-orders/$id/status"), clerk, mapOf("status" to "SERVED"))

            fun lines() =
                jdbc.queryForList(
                    "select ref_type,amount,vat_percent,vat_amount from folio_charges where ref_id=? order by ref_type",
                    id,
                )
            assertEquals(
                listOf(
                    mapOf("ref_type" to "SERVICE_ORDER", "amount" to 40_000L, "vat_percent" to 8, "vat_amount" to 3_200L),
                    mapOf("ref_type" to "SERVICE_ORDER_VAT_EXEMPT", "amount" to 10_000L, "vat_percent" to null, "vat_amount" to 0L),
                ),
                lines(),
            )
            val folio = call(get("/api/billing/accommodations/hotel-a/bookings/bk-in/folio"), owner)
            assertEquals(50_000, folio["subtotal"].asLong())
            assertEquals(3_200, folio["vat"].asLong())
            assertEquals(53_200, folio["total"].asLong())
            val exempt = folio["charges"].single { it["vatPercent"].isNull }
            assertEquals(0, exempt["vatAmount"].asLong())

            // Dropping the exempt item empties its line; the taxed line follows the new quantity.
            call(
                patch("$base/service-orders/$id"),
                clerk,
                mapOf(
                    "version" to served["version"].asLong(),
                    "items" to listOf(line(cola, 1)),
                    "stockDisposition" to disposition(cola, returned = 0, consumed = 1),
                ),
            )
            assertEquals(8, stock(cola))
            assertEquals(listOf(20_000L, 0L), lines().map { it["amount"] })
            assertEquals(listOf(1_600L, 0L), lines().map { it["vat_amount"] })
            call(
                post("$base/service-orders/$id/cancel"),
                clerk,
                mapOf("reason" to "Guest refused", "stockDisposition" to disposition(cola, returned = 1)),
            )
            assertEquals(listOf(0L, 0L), lines().map { it["amount"] })
        }

        @Test fun `walk-in orders are paid on the spot through the cash book`() {
            val cola = goods("Cola", stock = 5)
            val walkIn =
                mapOf(
                    "type" to "FNB",
                    "customerName" to "Walk-in",
                    "serveNow" to true,
                    "paymentMethod" to "CASH",
                    "items" to listOf(line(cola, 2)),
                )
            call(post("$base/service-orders"), clerk, walkIn, 400).let {
                assertEquals("INVENTORY_INVALID_INPUT", it["code"].asText())
                assertEquals("Idempotency-Key", it["params"]["field"].asText())
            }
            val gate = call(post("$base/service-orders").header("Idempotency-Key", "wi-1"), clerk, walkIn, 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", gate["code"].asText())
            assertEquals(0, count("select count(*) from service_orders"))
            assertEquals(5, stock(cola))
            call(post("/api/finance/accommodations/hotel-a/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            // The failed attempt rolled back, so its key is still free.
            val paid = call(post("$base/service-orders").header("Idempotency-Key", "wi-1"), clerk, walkIn, 201)
            assertEquals("CASH", paid["paymentMethod"].asText())
            assertEquals(3, stock(cola))
            val entry = jdbc.queryForMap("select * from cash_entries where id=?", paid["cashEntryId"].asText())
            assertEquals("SERVICE_ORDER", entry["ref_type"])
            assertEquals(paid["id"].asText(), entry["ref_id"])
            assertEquals(40_000L, entry["amount"])
            val changedBooking =
                call(
                    post("$base/service-orders").header("Idempotency-Key", "wi-1"),
                    clerk,
                    walkIn + ("bookingId" to "bk-in"),
                    409,
                )
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", changedBooking["code"].asText())
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(1, count("select count(*) from cash_entries where ref_type='SERVICE_ORDER'"))
            assertEquals(3, stock(cola))

            val unpaid = call(post("$base/service-orders"), clerk, walkIn - "serveNow" - "paymentMethod", 201)
            val serve = "$base/service-orders/${unpaid["id"].asText()}/status"
            call(post(serve), clerk, mapOf("status" to "SERVED", "paymentMethod" to "CARD"), 400).let {
                assertEquals("Idempotency-Key", it["params"]["field"].asText())
            }
            assertEquals(
                "INVENTORY_ORDER_PAYMENT_REQUIRED",
                call(
                    post(serve).header("Idempotency-Key", "wi-2"),
                    clerk,
                    mapOf("status" to "SERVED"),
                    409,
                )["code"].asText(),
            )
            val card =
                call(
                    post(serve).header("Idempotency-Key", "wi-2"),
                    clerk,
                    mapOf(
                        "status" to "SERVED",
                        "paymentMethod" to "CARD",
                    ),
                )
            assertEquals("CARD", card["paymentMethod"].asText())
            assertFalse(card["cashEntryId"].isNull)
            // A retried serve replays the order instead of failing on its new status or paying twice.
            val replayed =
                call(post(serve).header("Idempotency-Key", "wi-2"), clerk, mapOf("status" to "SERVED", "paymentMethod" to "CARD"))
            assertEquals(card["cashEntryId"], replayed["cashEntryId"])
            assertEquals(
                "INVENTORY_IDEMPOTENCY_CONFLICT",
                call(
                    post(serve).header("Idempotency-Key", "wi-1"),
                    clerk,
                    mapOf("status" to "SERVED", "paymentMethod" to "CARD"),
                    409,
                )["code"]
                    .asText(),
            )
            call(
                patch("$base/service-orders/${card["id"].asText()}"),
                clerk,
                mapOf("version" to card["version"].asLong(), "note" to "x"),
                409,
            )

            call(
                post("$base/service-orders/${paid["id"].asText()}/cancel"),
                clerk,
                mapOf("reason" to "Spilled", "stockDisposition" to disposition(cola, returned = 0, wasted = 2)),
            )
            assertEquals("VOID", jdbc.queryForObject("select status from cash_entries where id=?", String::class.java, entry["id"]))
            assertEquals(1, count("select count(*) from cash_entries where void_of_id='${entry["id"]}'"))
            // The cash book holds every method: the CASH entry, its reversal and the CARD entry.
            assertEquals(3, count("select count(*) from cash_entries"))
            assertEquals(1, stock(cola))
            call(post("$base/service-orders").header("Idempotency-Key", "wi-booking"), clerk, walkIn + ("bookingId" to "bk-in"), 400).let {
                assertEquals("paymentMethod", it["params"]["field"].asText())
            }
        }

        @Test fun `an order naming no room of a group booking is refused when it is placed`() {
            val starts = Instant.parse("2026-09-24T03:00:00Z")
            BookedRoomFixtures.room(jdbc, "hotel-a", "bk-in", "bk-in-room-2", "IN_HOUSE", starts, starts.plus(Duration.ofDays(4)))
            BookedRoomFixtures.link(jdbc, "hotel-a", "bk-in", "bk-in-room-2")
            val cola = goods("Cola", stock = 10)
            val order = mapOf("type" to "FNB", "bookingId" to "bk-in", "items" to listOf(line(cola, 1)))
            val staged = call(post("$base/service-orders"), clerk, order, 409)
            assertEquals("BILLING_ORDER_ROOM_REQUIRED", staged["code"].asText())
            val served = order + ("serveNow" to true)
            call(post("$base/service-orders").header("Idempotency-Key", "group-1"), clerk, served, 409)
            assertEquals(0, count("select count(*) from service_orders"))
            call(post("$base/service-orders"), clerk, order + ("reservationId" to "bk-in-room-2"), 201)
        }

        @Test fun `a walk-in sale shows and collects the VAT, and its sales report keeps it apart from revenue`() {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('policy-tax.vat','hotel-a','tax.vat',cast(? as jsonb),now(),now())",
                "{\"enabled\":true,\"percent\":8}",
            )
            val cola = goods("Cola", stock = 10)
            val water =
                call(
                    post("$base/items"),
                    keeper,
                    item("Water", "SERVICE", price = 10_001) + ("hasVat" to false),
                    201,
                )["id"].asText()
            val items = listOf(line(cola, 2), line(water, 1))
            val preview = call(post("$base/service-orders/preview"), clerk, mapOf("items" to items))
            assertEquals(50_001, preview["total"].asLong())
            assertEquals(53_201, preview["guestTotal"].asLong())
            assertEquals(0, count("select count(*) from service_orders"))
            call(post("$base/service-orders/preview"), keeper, mapOf("items" to items), 403)
            call(post("$base/service-orders/preview"), clerk, mapOf("items" to emptyList<Any>()), 400)
            call(post("/api/finance/accommodations/hotel-a/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            val sale =
                mapOf(
                    "type" to "FNB",
                    "customerName" to "Walk-in",
                    "serveNow" to true,
                    "paymentMethod" to "CASH",
                    "items" to items,
                )
            val paid = call(post("$base/service-orders").header("Idempotency-Key", "vat-1"), clerk, sale, 201)
            assertEquals(50_001, paid["total"].asLong())
            assertEquals(53_201, paid["guestTotal"].asLong())
            val entry = jdbc.queryForMap("select * from cash_entries where id=?", paid["cashEntryId"].asText())
            assertEquals(53_201L, entry["amount"])
            assertEquals(
                50_001L,
                jdbc.queryForObject(
                    "select sum(revenue_delta) from inventory_service_sale_entries where order_id=?",
                    Long::class.java,
                    paid["id"].asText(),
                ),
            )
            assertEquals(
                3_200L,
                jdbc.queryForObject(
                    "select sum(vat_delta) from inventory_service_sale_entries where order_id=?",
                    Long::class.java,
                    paid["id"].asText(),
                ),
            )
            val day = paid["servedAt"].asText().let { Instant.parse(it).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toLocalDate() }
            val report = call(get("/api/reporting/accommodations/hotel-a/reports/services?from=$day&to=$day"), owner)
            assertEquals(
                listOf(50_001L, 3_200L),
                listOf(report["totals"]["revenue"].asLong(), report["totals"]["vat"].asLong()),
            )
            // The same key replays the sale without a second cash line, and a cancel takes back what was collected.
            call(post("$base/service-orders").header("Idempotency-Key", "vat-1"), clerk, sale, 201)
            assertEquals(1, count("select count(*) from cash_entries"))
            call(
                post("$base/service-orders/${paid["id"].asText()}/cancel"),
                clerk,
                mapOf("reason" to "Spilled", "stockDisposition" to disposition(cola, returned = 2, wasted = 0)),
            )
            assertEquals(53_201, jdbc.queryForObject("select amount from cash_entries where void_of_id=?", Long::class.java, entry["id"]))
            // A sale taken while VAT is on and served after it changes keeps the rate it was opened with, like a booking order.
            val open = call(post("$base/service-orders"), clerk, sale - "serveNow" - "paymentMethod", 201)
            jdbc.update("update business_policies set value='{\"enabled\":false,\"percent\":8}'::jsonb where id='policy-tax.vat'")
            val served =
                call(
                    post("$base/service-orders/${open["id"].asText()}/status").header("Idempotency-Key", "vat-2"),
                    clerk,
                    mapOf("status" to "SERVED", "paymentMethod" to "CARD"),
                )
            assertEquals(
                53_201,
                jdbc.queryForObject("select amount from cash_entries where id=?", Long::class.java, served["cashEntryId"].asText()),
            )
            assertEquals(50_001, call(post("$base/service-orders/preview"), clerk, mapOf("items" to items))["guestTotal"].asLong())
        }

        @Test fun `a retried walk-in payment replays its order once`() {
            val cola = goods("Cola", stock = 10)
            call(post("/api/finance/accommodations/hotel-a/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            val body =
                mapOf(
                    "type" to "FNB",
                    "customerName" to "Walk-in",
                    "serveNow" to true,
                    "paymentMethod" to "CASH",
                    "items" to listOf(line(cola, 2)),
                )
            val first = call(post("$base/service-orders").header("Idempotency-Key", "retry-1"), clerk, body, 201)
            val again = call(post("$base/service-orders").header("Idempotency-Key", "retry-1"), clerk, body, 201)
            assertEquals(first["id"], again["id"])
            assertEquals(first["cashEntryId"], again["cashEntryId"])
            val other = body + ("items" to listOf(line(cola, 3)))
            val conflict = call(post("$base/service-orders").header("Idempotency-Key", "retry-1"), clerk, other, 409)
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", conflict["code"].asText())
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(1, count("select count(*) from cash_entries"))
            assertEquals(8, stock(cola))

            // Concurrent retries of one key wait for the first and replay it: one order, one payment, one decrement.
            val raced = race(4) { call(post("$base/service-orders").header("Idempotency-Key", "retry-2"), clerk, body, null) }
            assertTrue(raced.all { it.first == 201 }, raced.toString())
            assertEquals(1, raced.map { it.second["id"].asText() }.toSet().size, raced.toString())
            assertEquals(2, count("select count(*) from service_orders"))
            assertEquals(2, count("select count(*) from cash_entries where ref_type='SERVICE_ORDER'"))
            assertEquals(6, stock(cola))

            // A key the cash book holds for another owner never replays as an order.
            call(
                post("/api/finance/accommodations/hotel-a/cash-entries").header("Idempotency-Key", "manual"),
                owner,
                mapOf("direction" to "IN", "group" to "OTHER_IN", "amount" to 5_000, "method" to "CASH"),
                201,
            )
            val foreign = call(post("$base/service-orders").header("Idempotency-Key", "manual"), clerk, body, 409)
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", foreign["code"].asText())
            assertEquals(6, stock(cola))
        }

        @Test fun `multi-item booking creation replays regardless of persisted line order and rejects changed intent`() {
            val a = goods("Replay A", stock = 10)
            val b = goods("Replay B", stock = 10)
            val body =
                mapOf(
                    "type" to "FNB",
                    "bookingId" to "bk-in",
                    "serveNow" to true,
                    "items" to listOf(line(a, 2), line(b, 1)),
                )
            val first = call(post("$base/service-orders").header("Idempotency-Key", "multi"), clerk, body, 201)
            val id = first["id"].asText()
            // Force the repository's order opposite to the request; no probabilistic UUID-dependent test.
            jdbc.update("update service_order_items set created_at=created_at + interval '1 second' where order_id=? and item_id=?", id, a)
            val again = call(post("$base/service-orders").header("Idempotency-Key", "multi"), clerk, body, 201)
            assertEquals(id, again["id"].asText())
            assertEquals(first["version"], again["version"])
            assertEquals(8, stock(a))
            assertEquals(9, stock(b))
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(listOf(60_000L), serviceCharges(id))
            val changed = body + ("items" to listOf(line(a, 3), line(b, 1)))
            assertEquals(
                "INVENTORY_IDEMPOTENCY_CONFLICT",
                call(post("$base/service-orders").header("Idempotency-Key", "multi"), clerk, changed, 409)["code"].asText(),
            )
        }

        @Test fun `serving a booking twice returns its version without another movement or folio charge`() {
            val a = goods("Serve replay", stock = 10)
            val created =
                call(
                    post("$base/service-orders"),
                    clerk,
                    mapOf("type" to "FNB", "bookingId" to "bk-in", "items" to listOf(line(a, 2))),
                    201,
                )
            val id = created["id"].asText()
            val path = "$base/service-orders/$id/status"
            val first = call(post(path), clerk, mapOf("status" to "SERVED"))
            val again = call(post(path), clerk, mapOf("status" to "SERVED"))
            assertEquals(first, again)
            assertEquals(8, stock(a))
            assertEquals(listOf(40_000L), serviceCharges(id))
            assertEquals(1, count("select count(*) from inventory_movements where source='SERVICE_ORDER' and source_id='$id'"))
            call(post(path), clerk, mapOf("status" to "SERVED", "paymentMethod" to "CASH"), 400)
            call(post(path), clerk, mapOf("status" to "PREPARING"), 409)
        }

        @Test fun `zero-total walk-in serve retries without cash receipt but refuses a different payment method`() {
            val a = goods("Complimentary", stock = 10, price = 0)
            val created =
                call(
                    post("$base/service-orders"),
                    clerk,
                    mapOf("type" to "FNB", "customerName" to "Complimentary guest", "items" to listOf(line(a, 1))),
                    201,
                )
            val id = created["id"].asText()
            val path = "$base/service-orders/$id/status"
            val body = mapOf("status" to "SERVED")
            val first = call(post(path).header("Idempotency-Key", "free-serve"), clerk, body)
            val again = call(post(path).header("Idempotency-Key", "free-serve"), clerk, body)
            assertEquals(first, again)
            assertEquals(9, stock(a))
            assertEquals(0, count("select count(*) from cash_entries"))
            call(post(path).header("Idempotency-Key", "free-serve"), clerk, body + ("paymentMethod" to "CASH"), 409)
        }

        @Test fun `a retried booking order served at once charges the folio once`() {
            val cola = goods("Cola", stock = 10)
            val body = mapOf("type" to "FNB", "bookingId" to "bk-in", "serveNow" to true, "items" to listOf(line(cola, 2)))
            call(post("$base/service-orders"), clerk, body, 400).let {
                assertEquals("Idempotency-Key", it["params"]["field"].asText())
            }
            val first = call(post("$base/service-orders").header("Idempotency-Key", "bk-retry"), clerk, body, 201)
            val again = call(post("$base/service-orders").header("Idempotency-Key", "bk-retry"), clerk, body, 201)
            assertEquals(first["id"], again["id"])
            assertEquals(first["code"], again["code"])
            val other = body + ("items" to listOf(line(cola, 3)))
            val conflict = call(post("$base/service-orders").header("Idempotency-Key", "bk-retry"), clerk, other, 409)
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", conflict["code"].asText())
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(listOf(40_000L), serviceCharges(first["id"].asText()))
            assertEquals(8, stock(cola))

            // Concurrent retries wait for the first and replay it: one order, one folio line, one decrement.
            val raced = race(4) { call(post("$base/service-orders").header("Idempotency-Key", "bk-race"), clerk, body, null) }
            assertTrue(raced.all { it.first == 201 }, raced.toString())
            assertEquals(1, raced.map { it.second["id"].asText() }.toSet().size, raced.toString())
            assertEquals(2, count("select count(*) from folio_charges where type='SERVICE'"))
            assertEquals(6, stock(cola))
        }

        @Test fun `a retried free walk-in order is served once`() {
            val cola = goods("Cola", stock = 10, price = 0)
            val body = mapOf("type" to "FNB", "customerName" to "Walk-in", "serveNow" to true, "items" to listOf(line(cola, 2)))
            val first = call(post("$base/service-orders").header("Idempotency-Key", "free-1"), clerk, body, 201)
            assertEquals(0, first["total"].asLong())
            val again = call(post("$base/service-orders").header("Idempotency-Key", "free-1"), clerk, body, 201)
            assertEquals(first["id"], again["id"])
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(0, count("select count(*) from cash_entries"))
            assertEquals(8, stock(cola))
        }

        @Test fun `concurrent served cancellation records one physical return and one financial credit`() {
            val cola = goods("Cola", stock = 5)
            val id = order("bk-in", line(cola, 2), serveNow = true)["id"].asText()
            val body = mapOf("reason" to "Guest refund", "stockDisposition" to disposition(cola, returned = 1, consumed = 1))
            val results = race(4) { call(post("$base/service-orders/$id/cancel"), clerk, body, null) }
            assertEquals(1, results.count { it.first == 200 }, results.toString())
            assertTrue(results.filter { it.first != 200 }.all { it.first == 409 }, results.toString())
            assertEquals(4, stock(cola))
            assertEquals(listOf(0L), serviceCharges(id))
            assertEquals(1, count("select count(*) from service_order_stock_adjustments where order_id='$id'"))
            assertEquals(1, count("select count(*) from inventory_movements where source='SERVICE_ORDER_REVERSAL' and source_id='$id'"))
        }

        @Test fun `late cancellation failure rolls back physical audit stock and folio credit`() {
            val cola = goods("Cola", stock = 5)
            val id = order("bk-in", line(cola, 2), serveNow = true)["id"].asText()
            jdbc.execute(
                """
                create function reject_order_cancellation() returns trigger language plpgsql as 'begin
                  if NEW.status = ''CANCELLED'' then raise exception ''Injected cancellation failure''; end if;
                  return NEW;
                end';
                create trigger reject_order_cancellation before update on service_orders for each row execute function reject_order_cancellation();
                """.trimIndent(),
            )
            try {
                call(
                    post("$base/service-orders/$id/cancel"),
                    clerk,
                    mapOf("reason" to "Guest refund", "stockDisposition" to disposition(cola, returned = 1, wasted = 1)),
                    500,
                )
                assertEquals(3, stock(cola))
                assertEquals(listOf(40_000L), serviceCharges(id))
                assertEquals("SERVED", call(get("$base/service-orders/$id"), clerk)["status"].asText())
                assertEquals(0, count("select count(*) from service_order_stock_adjustments where order_id='$id'"))
                assertEquals(0, count("select count(*) from inventory_movements where source='SERVICE_ORDER_REVERSAL' and source_id='$id'"))
            } finally {
                jdbc.execute("drop trigger reject_order_cancellation on service_orders; drop function reject_order_cancellation()")
            }
        }

        @Test fun `concurrent orders never take stock below zero`() {
            val cola = goods("Cola", stock = 3)
            val body = mapOf("type" to "FNB", "bookingId" to "bk-in", "serveNow" to true, "items" to listOf(line(cola, 1)))
            val results =
                race(8) { call(post("$base/service-orders").header("Idempotency-Key", "stock-${UUID.randomUUID()}"), clerk, body, null) }
            assertEquals(3, results.count { it.first == 201 }, results.toString())
            assertTrue(
                results.filter { it.first != 201 }.all { it.second["code"].asText() == "INVENTORY_STOCK_NEGATIVE" },
                results.toString(),
            )
            assertEquals(0, stock(cola))
            assertEquals(3, count("select count(*) from inventory_movements where source='SERVICE_ORDER'"))
            assertEquals(3, count("select count(*) from folio_charges where type='SERVICE'"))
            assertEquals(3, count("select count(distinct code) from service_orders"))

            val drafts = (1..4).map { call(post("$base/documents"), keeper, document("OUT", line(cola, 1)), 201)["id"].asText() }
            call(
                post("$base/documents"),
                keeper,
                receipt(cola, 2),
                201,
            )["id"].let { call(post("$base/documents/${it.asText()}/post"), keeper) }
            val posts = race(4) { call(post("$base/documents/${drafts[nextIndex()]}/post"), keeper, null, null) }
            assertEquals(2, posts.count { it.first == 200 }, posts.toString())
            assertEquals(0, stock(cola))
        }

        @Test fun `service sales preserve the served day and post signed edits and cancellation on their own days`() {
            val item = goods("Journal item", stock = 10)
            val served = order("bk-in", line(item, 2), serveNow = true)
            val id = served["id"].asText()

            fun revenue(day: LocalDate) =
                salesFacts
                    .execute(InventoryFactsQuery("hotel-a", day, day))
                    .items
                    .single()
                    .revenue
            assertEquals(40_000, revenue(TODAY))
            clock.now = START.plus(Duration.ofDays(1))
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            val edited =
                call(
                    patch("$base/service-orders/$id"),
                    clerk,
                    mapOf(
                        "version" to served["version"].asLong(),
                        "items" to listOf(line(item, 1)),
                        "stockDisposition" to disposition(item, returned = 1),
                    ),
                )
            assertEquals(40_000, revenue(TODAY))
            assertEquals(-20_000, revenue(TODAY.plusDays(1)))
            call(post("$base/service-orders/$id/status"), clerk, mapOf("status" to "SERVED"))
            assertEquals(2, count("select count(*) from inventory_service_sale_entries where order_id='$id'"))
            clock.now = START.plus(Duration.ofDays(2))
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            call(
                post("$base/service-orders/$id/cancel"),
                clerk,
                mapOf(
                    "reason" to "Returned",
                    "stockDisposition" to disposition(item, returned = 1),
                ),
            )
            assertEquals(40_000, revenue(TODAY))
            assertEquals(-20_000, revenue(TODAY.plusDays(1)))
            assertEquals(-20_000, revenue(TODAY.plusDays(2)))
            assertEquals(3, count("select count(*) from inventory_service_sale_entries where order_id='$id'"))
            assertEquals(10, stock(item))
            assertEquals(1, edited["items"].size())
        }

        @Test fun `historical stock and receipt cost survive later sales receipts stocktakes voids and deactivation`() {
            val cola = goods("Historical cola", stock = 10, unitCost = 7_000)
            val receiptId =
                jdbc.queryForObject(
                    "select source_id from inventory_movements where item_id=? and source='DOCUMENT'",
                    String::class.java,
                    cola,
                )!!

            fun historical() = stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.single { it.itemId == cola }
            assertEquals(10, historical().stock)
            clock.now = START.plus(Duration.ofDays(1))
            keeper = login("STAFF", "keeper@example.test", "hotel-a")
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            order("bk-in", line(cola, 3), serveNow = true)
            val receipt = call(post("$base/documents"), keeper, receipt(cola, 5, unitCost = 9_000, payment = TRANSFER), 201)["id"].asText()
            call(post("$base/documents/$receipt/post"), keeper)
            val count = call(post("$base/documents"), keeper, document("STOCKTAKE", line(cola, 20)), 201)["id"].asText()
            call(post("$base/documents/$count/post"), keeper)
            call(post("$base/documents/$receiptId/void"), keeper, mapOf("reason" to "Later receipt correction"))
            assertEquals(10, stock(cola))
            call(patch("$base/items/$cola"), keeper, mapOf("isActive" to false))
            val later = goods("Created after period", stock = 4)
            val old = historical()
            assertEquals(10, old.stock)
            assertEquals(10, old.received)
            assertEquals(0, old.issued)
            assertEquals(0, old.consumed)
            assertEquals(7_000L, old.lastUnitCost)
            assertFalse(old.active) // Metadata remains current; inactive items must not disappear from history.
            assertFalse(stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.any { it.itemId == later })
            val current =
                stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY.plusDays(1), TODAY.plusDays(1))).items.single {
                    it.itemId ==
                        cola
                }
            assertEquals(10, current.stock)
            assertEquals(9_000L, current.lastUnitCost)
        }

        @Test fun `historical stock preserves an imported opening balance instead of assuming ledger starts at zero`() {
            val item = goods("Imported baseline")
            jdbc.update("update catalog_items set stock=7 where id=?", item)
            clock.now = START.plus(Duration.ofDays(1))
            keeper = login("STAFF", "keeper@example.test", "hotel-a")
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            val issue = call(post("$base/documents"), keeper, document("OUT", line(item, 2)), 201)["id"].asText()
            call(post("$base/documents/$issue/post"), keeper)
            assertEquals(5, stock(item))
            val historical = stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.single()
            assertEquals(7, historical.stock)
            assertEquals(null, historical.lastUnitCost)
        }

        @Test fun `reporting reads stock and service sales facts per business day`() {
            val cola = goods("Cola", stock = 10, unitCost = 7_000)
            order("bk-in", line(cola, 3), serveNow = true)
            val facts = stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.single()
            assertEquals(7, facts.stock)
            assertEquals(10, facts.received)
            assertEquals(3, facts.consumed)
            assertEquals(7_000L, facts.lastUnitCost)
            val sales = salesFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY)).items.single()
            assertEquals(3, sales.qty)
            assertEquals(60_000, sales.revenue)
            assertEquals(1, sales.orders)
            assertTrue(salesFacts.execute(InventoryFactsQuery("hotel-a", TODAY.minusDays(1), TODAY.minusDays(1))).items.isEmpty())
            val range =
                assertThrows(
                    InventoryOperationException::class.java,
                ) { stockFacts.execute(InventoryFactsQuery("hotel-a", TODAY, TODAY.minusDays(1))) }
            assertEquals("INVENTORY_INVALID_INPUT", range.code)
        }

        private var index = 0

        @Synchronized private fun nextIndex() = index++

        private fun goods(
            name: String,
            stock: Int = 0,
            unitCost: Long = 0,
            price: Long = 20_000,
        ): String {
            val id = call(post("$base/items"), keeper, item(name, "GOODS", price = price), 201)["id"].asText()
            if (stock > 0) {
                val doc =
                    call(
                        post("$base/documents"),
                        keeper,
                        receipt(
                            id,
                            stock,
                            unitCost = unitCost,
                            payment =
                                TRANSFER.takeIf {
                                    unitCost >
                                        0
                                },
                        ),
                        201,
                    )["id"].asText()
                call(post("$base/documents/$doc/post"), keeper)
            }
            return id
        }

        private fun postReceipt(
            itemId: String,
            supplierId: String,
            qty: Int,
            unitCost: Long,
            dueDate: String? = null,
        ): String {
            val body =
                mutableMapOf<String, Any>(
                    "type" to "IN",
                    "supplierId" to supplierId,
                    "payment" to listOfNotNull("mode" to "LATER", dueDate?.let { "dueDate" to it }).toMap(),
                    "lines" to listOf(line(itemId, qty, unitCost)),
                )
            val id = call(post("$base/documents"), keeper, body, 201)["id"].asText()
            call(post("$base/documents/$id/post"), keeper)
            return id
        }

        private fun order(
            bookingId: String,
            vararg items: Map<String, Any>,
            serveNow: Boolean = false,
        ) = call(
            post("$base/service-orders").also { if (serveNow) it.header("Idempotency-Key", "order-${UUID.randomUUID()}") },
            clerk,
            mapOf(
                "type" to "FNB",
                "bookingId" to bookingId,
                "serveNow" to serveNow,
                "items" to items.toList(),
            ),
            201,
        )

        private fun item(
            name: String,
            type: String,
            price: Any = 20_000,
            lowThreshold: Int = 0,
        ) = mapOf("name" to name, "type" to type, "group" to "FNB", "price" to price, "lowThreshold" to lowThreshold) +
            // Goods are counted, so they always state a unit; a service leaves it to the default.
            if (type == "GOODS") mapOf("unit" to "chai") else emptyMap()

        private fun internalItem(
            name: String,
            group: String = "LINEN",
            lowThreshold: Int = 0,
        ) = mapOf("name" to name, "group" to group, "unit" to "cái", "lowThreshold" to lowThreshold)

        private fun line(
            itemId: String,
            qty: Int,
            unitCost: Long? = null,
        ) = listOfNotNull("itemId" to itemId, "qty" to qty, unitCost?.let { "unitCost" to it }).toMap()

        private fun receipt(
            itemId: String,
            qty: Int,
            unitCost: Long = 0,
            payment: Map<String, Any>? = null,
        ) = listOfNotNull("type" to "IN", "lines" to listOf(line(itemId, qty, unitCost)), payment?.let { "payment" to it }).toMap()

        private fun document(
            type: String,
            vararg lines: Map<String, Any>,
        ) = mapOf("type" to type, "lines" to lines.toList())

        private fun disposition(
            itemId: String,
            returned: Int,
            consumed: Int = 0,
            wasted: Int = 0,
        ) = mapOf(
            "reason" to "Physical reconciliation",
            "items" to listOf(mapOf("itemId" to itemId, "returnedQty" to returned, "consumedQty" to consumed, "wastedQty" to wasted)),
        )

        private fun stock(itemId: String) = jdbc.queryForObject("select stock from catalog_items where id=?", Int::class.java, itemId)

        private fun internalStock(itemId: String) =
            jdbc.queryForObject("select stock from internal_items where id=?", Int::class.java, itemId)

        private fun serviceCharges(orderId: String): List<Long?> =
            jdbc.queryForList(
                "select amount from folio_charges where type='SERVICE' and ref_type in ('SERVICE_ORDER','SERVICE_ORDER_VAT_EXEMPT') and ref_id=?",
                Long::class.java,
                orderId,
            )

        private fun assertDraftUntouched(
            documentId: String,
            itemId: String,
        ) {
            assertEquals("DRAFT", call(get("$base/documents/$documentId"), keeper)["status"].asText())
            assertEquals(0, stock(itemId))
            assertEquals(0, count("select count(*) from cash_entries"))
            assertEquals(0, count("select count(*) from inventory_movements where source_id='$documentId'"))
        }

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)

        private fun booking(
            id: String,
            scope: String,
            status: String,
        ) {
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,hold_expires_at," +
                    "checked_in_at,checked_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,?,?,?,'DIRECT',?,?,?,null,?,null,'OWNER','owner',now(),now())",
                id,
                scope,
                id.uppercase(),
                "guest-$scope",
                status,
                Timestamp.from(START.minus(Duration.ofHours(1))),
                Timestamp.from(START.plus(Duration.ofDays(2))),
                if (status == "CHECKED_IN") Timestamp.from(START) else null,
            )
        }

        private fun bookedRoom(
            scope: String,
            bookingId: String,
            status: String,
        ) = BookedRoomFixtures.room(
            jdbc,
            scope,
            bookingId,
            "$bookingId-room",
            status,
            START.minus(Duration.ofHours(1)),
            START.plus(Duration.ofDays(2)),
        )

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
            if (expected == null) (node as ObjectNode).put("_status", response.status)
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
