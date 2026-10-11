package com.diid.stayflow.inventory

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.OpenReservationFolioCommand
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.booking.BookedRoomFixtures
import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.nio.file.Files
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.Base64

/** The PWA minimart end to end: the guest orders, a housekeeper delivers through the task, the desk only cancels. */
@SpringBootTest(
    properties = [
        "task.deadlines.enabled=false",
        "staff.work-shift.expiry-enabled=false",
        "notification.push.enabled=false",
        "communication.voice.enabled=false",
        "communication.runtime.scheduling-enabled=false",
    ],
)
@AutoConfigureMockMvc
@Import(InventoryPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class GuestOrderPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val guestTokens: GuestAccessTokens,
        private val clock: InventoryPostgresIntegrationTest.TestClock,
        private val openFolio: OpenFolioUseCase,
        private val openReservationFolio: OpenReservationFolioUseCase,
    ) {
        companion object {
            private val mediaRoot = Files.createTempDirectory("guest-order-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") {
                    GuestFixtures
                        .key(4)
                }
                registry.add("guest.identity-hash-key") {
                    GuestFixtures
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
                registry.add("task.media.root") { mediaRoot.toString() }
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private const val HOTEL = "hotel-a"
        }

        private lateinit var guest: String
        private lateinit var arriving: String
        private lateinit var keeper: String
        private lateinit var clerk: String
        private lateinit var maid: String
        private lateinit var cola: String
        private lateinit var beer: String
        private val base = "/api/inventory/accommodations/$HOTEL"
        private val shop = "$base/guest"
        private val tasks = "/api/task/accommodations/$HOTEL/tasks"

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('owner-a',?,?,'Owner',true,now(),now())",
                "owner-a@example.test",
                LoginIdentityFixture.forEmail(jdbc, "owner-a@example.test", "unused"),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values (?,'owner-a','Hotel','GUEST-SHOP','test','active','StayFlow',now(),now())",
                HOTEL,
            )
            // These cash-shift scenarios explicitly configure DAILY; unconfigured hotels now use OFF.
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('cash-daily',?,'finance.cash_shift_mode',cast(? as jsonb),now(),now())",
                HOTEL,
                """{"mode":"DAILY","businessDayClosesAt":"06:00"}""",
            )
            GuestFixtures
                .insert(jdbc, "guest", HOTEL, "G-1", "Guest")
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('floor',?,'F','Floor',now(),now())",
                HOTEL,
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('ready',?,'READY','Ready',now(),now())",
                HOTEL,
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('double',?,'D','Double',2,0,2,0,now(),now())",
                HOTEL,
            )
            stay("bk-in", "CHECKED_IN", "stay", "room-1", "IN_HOUSE")
            stay("bk-conf", "CONFIRMED", "arrival", "room-2", "PENDING")
            openFolio.execute(OpenFolioCommand(HOTEL, "bk-in"))
            staff(
                "keeper",
                listOf(
                    "inventory.item.read",
                    "inventory.item.manage",
                    "inventory.document.read",
                    "inventory.document.create",
                    "inventory.document.post",
                ),
            )
            staff(
                "clerk",
                listOf(
                    "inventory.item.read",
                    "inventory.service_order.read",
                    "inventory.service_order.create",
                    "inventory.service_order.update",
                    "billing.payment.create",
                    "booking.stay.check_out",
                    "finance.cash_shift.open",
                ),
            )
            staff("maid", listOf("task.task.read", "task.task.claim", "task.task.complete"), "housekeeper")
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            keeper = login("keeper@example.test")
            clerk = login("clerk@example.test")
            maid = login("maid@example.test")
            guest = guestTokens.issue("stay", HOTEL, START, START.plus(Duration.ofDays(2)))
            arriving = guestTokens.issue("arrival", HOTEL, START, START.plus(Duration.ofDays(2)))
            cola = goods("Cola", 3, 20_000, lowThreshold = 5)
            beer = goods("Beer", 10, 30_000)
        }

        /**
         * Room 1's stay becomes a native walk-in. A stay's kind is fixed when it is created (T11), so the walk-in replaces
         * the booking's stay row with the same id, room and dates instead of converting it.
         */
        private fun detachBookingOrigin() {
            jdbc.execute(
                """
                DO ${'$'}${'$'} DECLARE stay reservations%ROWTYPE; BEGIN
                    SELECT * INTO stay FROM reservations WHERE id='stay';
                    DELETE FROM reservations WHERE id='stay';
                    stay.stay_kind := 'WALK_IN';
                    stay.booking_id := NULL;
                    INSERT INTO reservations SELECT stay.*;
                    INSERT INTO folio_reservations(accommodation_id,folio_id,reservation_id,money_kind)
                        SELECT accommodation_id,id,'stay',kind FROM folios, unnest(ARRAY['STAY','SERVICE']) kind WHERE booking_id='bk-in';
                    UPDATE folios SET booking_id=NULL,primary_reservation_id='stay' WHERE booking_id='bk-in';
                    DELETE FROM bookings WHERE id='bk-in';
                END ${'$'}${'$'};
                """.trimIndent(),
            )
        }

        @Test fun `native stay orders services and receives collected cash without creating a booking`() {
            detachBookingOrigin()
            vat(8)
            val before = count("select count(*) from bookings")
            val effects = listOf(stock(cola), count("select count(*) from service_orders"), count("select count(*) from requests"))
            val preview = call(post("$shop/orders/preview"), body = mapOf("items" to listOf(line(cola, 1))))
            assertEquals(21_600L, preview["total"].asLong())
            assertEquals(effects, listOf(stock(cola), count("select count(*) from service_orders"), count("select count(*) from requests")))
            val placed =
                call(
                    post("$shop/orders").header("Idempotency-Key", "native-cash"),
                    body = order("CASH", null, cola to 1) + ("expectedTotal" to preview["total"].asLong()),
                    expected = 201,
                )
            val id = placed["id"].asText()
            val taskId = placed["taskId"].asText()
            deliver(taskId, cashCollected = true)
            val held = call(get("$base/service-orders/guest-cash"), clerk).single()
            assertTrue(held["bookingId"].isNull)
            assertEquals("room-1", held["roomId"].asText())
            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            call(post("$base/service-orders/$id/cash-received"), clerk)
            assertEquals(1, count("select count(*) from payments"))
            assertEquals(21_600L, jdbc.queryForObject("select sum(amount+vat_amount) from folio_charges", Long::class.java))
            assertEquals(21_600L, jdbc.queryForObject("select sum(amount) from payments", Long::class.java))
            call(post("$base/service-orders/$id/cash-received"), clerk, expected = 409)
            assertEquals(1, count("select count(*) from payments"))
            assertEquals(before, count("select count(*) from bookings"))
        }

        @ParameterizedTest
        @CsvSource("CASH,false", "BANK_TRANSFER,false", "CASH,true", "BANK_TRANSFER,true")
        fun `pending service cash is separate from posted money before and after the desk collects the rest`(
            method: String,
            native: Boolean,
        ) {
            if (native) detachBookingOrigin()
            vat(8)
            staff(
                "cashier",
                listOf(
                    "billing.folio.read",
                    "billing.payment.create",
                    "billing.payment.refund",
                    "finance.cash_shift.open",
                    "inventory.service_order.update",
                ),
            )
            val cashier = login("cashier@example.test")
            val placed =
                call(post("$shop/orders").header("Idempotency-Key", "pending-cash"), body = order("CASH", null, cola to 1), expected = 201)
            deliver(placed["taskId"].asText(), cashCollected = true)
            val billing = "/api/billing/accommodations/$HOTEL"

            fun folio(): JsonNode = call(get("$billing/reservations/stay/folio"), cashier)["folios"].single()["folio"]
            val folioId = folio()["id"].asText()
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description,quantity,unit_amount,amount," +
                    "origin_reservation_id,created_at,updated_at) values ('room-charge',?,?,'ROOM','STAY','Room',1,500000,500000,'stay',now(),now())",
                HOTEL,
                folioId,
            )
            val before = folio()
            assertEquals(521_600L, before["balance"].asLong())
            assertEquals(21_600L, before["pendingCashAmount"].asLong())
            assertEquals(0L, before["paid"].asLong())
            if (!native) {
                assertEquals(21_600L, call(get("$billing/bookings/bk-in/folio"), cashier)["pendingCashAmount"].asLong())
                assertEquals(
                    21_600L,
                    call(get("$billing/bookings/bk-in/folios"), cashier)["folios"].single()["folio"]["pendingCashAmount"].asLong(),
                )
            }
            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), cashier, mapOf("openingCash" to 0), 201)
            val due = before["balance"].asLong() - before["pendingCashAmount"].asLong()
            call(
                post("$billing/folios/$folioId/payments").param("reservationId", "stay").header("Idempotency-Key", "desk-rest"),
                cashier,
                mapOf("method" to method, "amount" to due),
                201,
            )
            assertEquals(21_600L, folio()["balance"].asLong())
            assertEquals(21_600L, folio()["pendingCashAmount"].asLong())
            // Pending cash is never refundable money, even though the guest has paid everything they owe.
            val refused =
                call(
                    post("$billing/folios/$folioId/refunds").header("Idempotency-Key", "no-refund"),
                    cashier,
                    mapOf("method" to method, "amount" to 1, "reason" to "Not received yet"),
                    409,
                )
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", refused["code"].asText())
            call(post("$base/service-orders/${placed["id"].asText()}/cash-received"), cashier)
            val after = folio()
            assertEquals(0L, after["pendingCashAmount"].asLong())
            assertEquals(0L, after["balance"].asLong())
            assertEquals(521_600L, after["paid"].asLong())
            assertEquals(2, after["payments"].size())
            assertTrue(after["payments"].any { it["method"].asText() == method && it["amount"].asLong() == 500_000L })
            call(post("$base/service-orders/${placed["id"].asText()}/cash-received"), cashier, expected = 409)
            assertEquals(2, count("select count(*) from payments"))
        }

        @ParameterizedTest
        @CsvSource("false,false", "false,true", "true,true")
        fun `service cash must reach reception before the remaining balance is transferred`(
            native: Boolean,
            byFolio: Boolean,
        ) {
            if (native) detachBookingOrigin()
            vat(8)
            staff(
                "cashier",
                listOf(
                    "billing.folio.read",
                    "billing.folio.transfer_receivable",
                    "billing.payment.create",
                    "finance.cash_shift.open",
                    "inventory.service_order.update",
                ),
            )
            val cashier = login("cashier@example.test")
            val placed =
                call(post("$shop/orders").header("Idempotency-Key", "transfer-cash"), body = order("CASH", null, cola to 1), expected = 201)
            deliver(placed["taskId"].asText(), cashCollected = true)
            val billing = "/api/billing/accommodations/$HOTEL"

            fun folio(): JsonNode = call(get("$billing/reservations/stay/folio"), cashier)["folios"].single()["folio"]
            val folioId = folio()["id"].asText()
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description,quantity,unit_amount,amount," +
                    "origin_reservation_id,created_at,updated_at) values ('room-charge',?,?,'ROOM','STAY','Room',1,500000,500000,'stay',now(),now())",
                HOTEL,
                folioId,
            )
            val path = if (byFolio) "$billing/folios/$folioId/receivable-transfers" else "$billing/bookings/bk-in/receivable-transfers"

            fun transfer(
                amount: Long,
                expected: Int,
            ): JsonNode =
                call(
                    post(path).header("Idempotency-Key", "transfer"),
                    cashier,
                    mapOf("amount" to amount, "partyName" to "Test company"),
                    expected,
                )
            val before = folio()
            val effects = listOf("payments", "debts", "cash_entries", "hotel_audit_events", "diflow_outbox")
            val counts = effects.map { count("select count(*) from $it") }
            val refused = transfer(before["balance"].asLong(), 409)
            assertEquals("BILLING_FOLIO_SERVICE_CASH_PENDING", refused["code"].asText())
            assertEquals(21_600L, refused["params"]["amount"].asLong())
            assertEquals(counts, effects.map { count("select count(*) from $it") })
            assertEquals(before, folio())

            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), cashier, mapOf("openingCash" to 0), 201)
            call(post("$base/service-orders/${placed["id"].asText()}/cash-received"), cashier)
            assertEquals(0L, folio()["pendingCashAmount"].asLong())
            assertEquals("BILLING_TRANSFER_BALANCE_CHANGED", transfer(before["balance"].asLong(), 409)["code"].asText())
            val accepted = transfer(500_000L, 201)
            val replay = transfer(500_000L, 201)
            assertEquals(accepted["payment"]["id"], replay["payment"]["id"])
            assertTrue(replay["idempotent"].asBoolean())
            assertEquals(0L, folio()["balance"].asLong())
            assertEquals(521_600L, folio()["paid"].asLong())
            assertEquals(2, count("select count(*) from payments"))
            assertEquals(1, count("select count(*) from debts"))
            assertEquals(500_000L, jdbc.queryForObject("select total from debts", Long::class.java))
        }

        @Test fun `pending cash for a walk-in excludes cash collected for another walk-in`() {
            detachBookingOrigin()
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('room-native',?,'NATIVE','double','floor','ready',now(),now())",
                HOTEL,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,room_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "select 'WALK_IN','native-sibling',accommodation_id,'room-native',room_type_id,rate_plan,base_amount,room_total," +
                    "status,'NATIVE02',starts_at,expires_at,checked_in_at,created_at,updated_at from reservations where id='stay'",
            )
            openReservationFolio.execute(OpenReservationFolioCommand(HOTEL, "native-sibling"))
            val ids =
                listOf("stay", "native-sibling").associateWith { stay ->
                    guest = guestTokens.issue(stay, HOTEL, START, START.plus(Duration.ofDays(2)))
                    val placed =
                        call(
                            post("$shop/orders").header("Idempotency-Key", "cash-$stay"),
                            body = order("CASH", null, cola to 1),
                            expected = 201,
                        )
                    deliver(placed["taskId"].asText(), cashCollected = true)
                    placed["id"].asText()
                }
            val cash = "$base/service-orders/guest-cash"
            for ((stay, id) in ids) {
                val held = call(get(cash).param("reservationId", stay), clerk).single()
                assertEquals(id, held["orderId"].asText())
                assertTrue(held["bookingId"].isNull)
            }
            assertEquals(ids.values.toSet(), call(get(cash), clerk).map { it["orderId"].asText() }.toSet())
            assertEquals(0, call(get(cash).param("reservationId", "missing-stay"), clerk).size())
            assertEquals(0, call(get(cash).param("bookingId", "bk-conf").param("reservationId", "stay"), clerk).size())
            call(get(cash).param("reservationId", "stay"), keeper, expected = 403)
            staff("folio-viewer", listOf("billing.folio.read"))
            val viewer = login("folio-viewer@example.test")
            val billing = "/api/billing/accommodations/$HOTEL"

            fun folios(stay: String): List<JsonNode> = call(get("$billing/reservations/$stay/folio"), viewer)["folios"].map { it["folio"] }
            assertEquals(20_000L, folios("stay").single()["pendingCashAmount"].asLong())
            assertEquals(20_000L, folios("native-sibling").single()["pendingCashAmount"].asLong())
            // Shared services with separate stay charges: only the SERVICE cover owns the held cash.
            val shared = folios("stay").single()["id"].asText()
            jdbc.execute(
                """
                DO ${'$'}${'$'} BEGIN
                    UPDATE folio_reservations SET folio_id='$shared'
                        WHERE reservation_id='native-sibling' AND money_kind='SERVICE';
                    UPDATE folio_charges SET folio_id='$shared'
                        WHERE origin_reservation_id='native-sibling' AND money_kind='SERVICE';
                END ${'$'}${'$'};
                """.trimIndent(),
            )
            assertEquals(40_000L, folios("stay").single()["pendingCashAmount"].asLong())
            assertEquals(listOf(0L, 40_000L), folios("native-sibling").map { it["pendingCashAmount"].asLong() }.sorted())
            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            call(post("$base/service-orders/${ids.getValue("stay")}/cash-received"), clerk)
            assertEquals(20_000L, folios("stay").single()["pendingCashAmount"].asLong())
            assertEquals(0, call(get(cash).param("reservationId", "stay"), clerk).size())
            assertEquals(ids.getValue("native-sibling"), call(get(cash), clerk).single()["orderId"].asText())
        }

        @Test fun `native stay desk order is scoped to its reservation and blocks departure until cancelled`() {
            detachBookingOrigin()
            val placed =
                call(
                    post("$base/service-orders"),
                    clerk,
                    mapOf("type" to "FNB", "reservationId" to "stay", "items" to listOf(line(cola, 1))),
                    201,
                )
            assertEquals("stay", placed["reservationId"].asText())
            assertTrue(placed["bookingId"].isNull)
            val path = "/api/booking/accommodations/$HOTEL/reservations/stay/checkout"
            val rejected = call(post(path), clerk, mapOf("keyReturned" to true), 409)
            assertEquals("BOOKING_CHECKOUT_OPEN_ROOM_ORDERS", rejected["code"].asText())
            call(post("$base/service-orders/${placed["id"].asText()}/cancel"), clerk, mapOf("reason" to "Khách đổi ý"))
            assertEquals(1, count("select count(*) from bookings"))
        }

        @Test fun `guest preview matches aggregate VAT rounding and never writes stock orders tasks or process events`() {
            vat(10)
            jdbc.update("update catalog_items set price=5 where id in (?,?)", cola, beer)

            fun effects() =
                listOf(
                    stock(cola),
                    stock(beer),
                    count("select count(*) from inventory_movements"),
                    count("select count(*) from service_orders"),
                    count("select count(*) from requests"),
                    count("select count(*) from diflow_outbox"),
                    count("select count(*) from folio_charges"),
                )
            val before = effects()
            val basket = mapOf("items" to listOf(line(cola, 1), line(beer, 1)))
            val preview = call(post("$shop/orders/preview"), body = basket)
            assertEquals(11, preview["total"].asLong())
            assertEquals(12, preview["items"].sumOf { it["lineTotal"].asLong() })
            assertEquals(listOf(6L, 6L), preview["items"].map { it["unitPrice"].asLong() })
            assertFalse(preview.has("id"))
            assertFalse(preview.has("taskId"))
            val quantity = call(post("$shop/orders/preview"), body = mapOf("items" to listOf(line(cola, 3))))
            assertEquals(17, quantity["total"].asLong())
            assertEquals(6, quantity["items"][0]["unitPrice"].asLong())
            assertEquals(before, effects())
            val placed =
                call(
                    post("$shop/orders").header("Idempotency-Key", "quoted"),
                    body = order("ROOM", null, cola to 1, beer to 1) + ("expectedTotal" to 11),
                    expected = 201,
                )
            assertEquals(preview["total"], placed["total"])
            assertEquals(preview["items"], placed["items"])
        }

        @Test fun `a changed confirmed total is rejected before effects and uncertain retries keep the accepted price`() {
            vat(8)
            val body = order("ROOM", null, cola to 1) + ("expectedTotal" to 21_600)
            val before = listOf(stock(cola), count("select count(*) from diflow_outbox"))
            jdbc.update("update catalog_items set price=20001 where id=?", cola)
            val rejected = call(post("$shop/orders").header("Idempotency-Key", "changed"), body = body, expected = 409)
            assertEquals("INVENTORY_ORDER_PRICE_CHANGED", rejected["code"].asText())
            assertEquals(21601, rejected["params"]["total"].asLong())
            assertEquals(before, listOf(stock(cola), count("select count(*) from diflow_outbox")))
            assertEquals(0, count("select count(*) from service_orders"))
            assertEquals(0, count("select count(*) from requests"))
            val refreshed = body + ("expectedTotal" to 21_601)
            val placed = call(post("$shop/orders").header("Idempotency-Key", "accepted"), body = refreshed, expected = 201)
            jdbc.update("update catalog_items set price=40000 where id=?", cola)
            vat(10)
            val retry = call(post("$shop/orders").header("Idempotency-Key", "accepted"), body = refreshed, expected = 201)
            assertEquals(placed, retry)
            val conflict =
                call(
                    post("$shop/orders").header("Idempotency-Key", "accepted"),
                    body = refreshed + ("expectedTotal" to 0),
                    expected = 409,
                )
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", conflict["code"].asText())
            assertEquals(1, count("select count(*) from service_orders"))
            assertEquals(1, count("select count(*) from requests"))
        }

        @Test fun `guest preview enforces live stay authority aggregated stock and strict input`() {
            val body = mapOf("items" to listOf(line(cola, 1)))
            call(post("$shop/orders/preview"), null, body, 401)
            call(post("$shop/orders/preview"), clerk, body, 403)
            call(post("/api/inventory/accommodations/foreign/guest/orders/preview"), body = body, expected = 403)
            val early = call(post("$shop/orders/preview"), arriving, body, 409)
            assertEquals("INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE", early["code"].asText())
            val short = call(post("$shop/orders/preview"), body = mapOf("items" to listOf(line(cola, 2), line(cola, 2))), expected = 409)
            assertEquals("INVENTORY_ORDER_STOCK_SHORT", short["code"].asText())
            assertEquals(3, short["params"]["stock"].asInt())
            call(post("$shop/orders/preview"), body = body + ("settlement" to "ROOM"), expected = 400)
            call(post("$shop/orders/preview"), body = mapOf("items" to listOf(mapOf("itemId" to cola, "qty" to 1.5))), expected = 400)
            call(post("$shop/orders/preview"), body = mapOf("items" to emptyList<Any>()), expected = 400)
            call(post("$shop/orders/preview"), body = mapOf("items" to List(101) { line(cola, 1) }), expected = 400)
            call(post("$shop/orders/preview"), body = mapOf("items" to listOf(line("foreign-item", 1))), expected = 404)
            jdbc.update("update catalog_items set is_active=false where id=?", cola)
            call(post("$shop/orders/preview"), body = body, expected = 400)
            jdbc.update("update catalog_items set is_active=true where id=?", cola)
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id=?", HOTEL)
            assertEquals("INVENTORY_PMS_MODE_EXTERNAL", call(post("$shop/orders/preview"), body = body, expected = 409)["code"].asText())
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id=?", HOTEL)
            clock.now = START.plus(Duration.ofDays(3))
            // REQ-05: an overdue booking still in house keeps its guest access; actual checkout closes it.
            call(post("$shop/orders/preview"), body = body)
            jdbc.update("update bookings set status='CHECKED_OUT',checked_out_at=now() where id='bk-in'")
            jdbc.update(
                "update reservations set checkout_finalized_at=?,expires_at=? where id='stay'",
                Timestamp.from(clock.now),
                Timestamp.from(clock.now),
            )
            call(post("$shop/orders/preview"), body = body, expected = 401)
            assertEquals(0, count("select count(*) from service_orders"))
            assertEquals(0, count("select count(*) from requests"))
        }

        @Test fun `preview uses mixed VAT exemption and strict optional confirmation amounts`() {
            vat(10)
            jdbc.update("update catalog_items set price=5, has_vat=false where id=?", cola)
            jdbc.update("update catalog_items set price=5 where id=?", beer)
            val preview = call(post("$shop/orders/preview"), body = mapOf("items" to listOf(line(cola, 1), line(beer, 1))))
            assertEquals(11, preview["total"].asLong())
            assertEquals(listOf(5L, 6L), preview["items"].map { it["unitPrice"].asLong() })
            val body = order("ROOM", null, cola to 1)
            for (invalid in listOf(-1, 1.5, "5")) {
                val rejected =
                    call(
                        post("$shop/orders").header("Idempotency-Key", "invalid"),
                        body = body + ("expectedTotal" to invalid),
                        expected = 400,
                    )
                assertEquals("expectedTotal", rejected["params"]["field"].asText())
            }
            assertEquals(0, count("select count(*) from service_orders"))
        }

        @Test fun `a guest orders for their stay and the folio is charged when the housekeeper delivers it`() {
            vat(8)
            val shelf = call(get("$shop/items"))["items"].associateBy { it["name"].asText() }
            assertEquals(21_600, shelf.getValue("Cola")["price"].asLong())
            assertEquals(3, shelf.getValue("Cola")["remaining"].asInt())
            assertTrue(shelf.getValue("Beer")["remaining"].isNull)
            assertEquals("INVENTORY_FORBIDDEN", call(get("$shop/items"), clerk, expected = 403)["code"].asText())
            val body = order("CASH", "Ít đá", cola to 2, beer to 1)
            val placed = call(post("$shop/orders").header("Idempotency-Key", "first"), body = body, expected = 201)
            val id = placed["id"].asText()
            val taskId = placed["taskId"].asText()
            assertEquals(
                listOf("NEW", "CASH", "75600"),
                listOf(placed["status"], placed["settlement"], placed["total"]).map { it.asText() },
            )
            assertEquals(listOf(1, 9), listOf(stock(cola), stock(beer)))
            val request = jdbc.queryForMap("select category,reservation_id,room_id,status,content from requests where id=?", taskId)
            assertEquals(
                listOf("serving", "stay", "room-1", "broadcasted"),
                listOf("category", "reservation_id", "room_id", "status").map {
                    request[it]
                },
            )
            assertEquals(
                "Đơn ${placed["code"].asText()}: Cola x2, Beer x1\nThu tiền mặt: 75.600\u00A0₫\nGhi chú: Ít đá",
                request["content"],
            )
            // Policy changes apply to new orders; a retry, delivery and folio retain the accepted rate.
            vat(10)
            assertEquals(75600, call(get("$shop/orders"))["items"][0]["total"].asInt())
            assertEquals(75600, call(post("$shop/orders").header("Idempotency-Key", "first"), body = body, expected = 201)["total"].asInt())
            // A retry returns the order already placed; the same key for another basket is refused.
            assertEquals(id, call(post("$shop/orders").header("Idempotency-Key", "first"), body = body, expected = 201)["id"].asText())
            assertEquals(listOf(1, 9, 1), listOf(stock(cola), stock(beer), count("select count(*) from requests")))
            val reused =
                call(
                    post("$shop/orders").header("Idempotency-Key", "first"),
                    body = order("ROOM", "Ít đá", cola to 2, beer to 1),
                    expected = 409,
                )
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", reused["code"].asText())
            assertEquals(listOf(id), call(get("$shop/orders"))["items"].map { it["id"].asText() })
            // The desk sees the guest order but leaves its progress to the delivery task.
            val desk = call(get("$base/service-orders/$id"), clerk)
            assertEquals(
                listOf("stay", taskId, "CASH"),
                listOf(desk["reservationId"], desk["taskId"], desk["settlement"]).map { it.asText() },
            )
            val advance = call(post("$base/service-orders/$id/status"), clerk, mapOf("status" to "PREPARING"), 409)
            assertEquals("INVENTORY_ORDER_GUEST_MANAGED", advance["code"].asText())
            val edit =
                call(
                    patch("$base/service-orders/$id"),
                    clerk,
                    mapOf(
                        "version" to desk["version"].asInt(),
                        "items" to listOf(line(cola, 1)),
                    ),
                    409,
                )
            assertEquals("INVENTORY_ORDER_GUEST_MANAGED", edit["code"].asText())
            deliver(taskId, cashCollected = false)
            val served = call(get("$shop/orders"))["items"][0]
            assertEquals("SERVED", served["status"].asText())
            assertFalse(served["servedAt"].isNull)
            assertEquals(listOf(1, 9), listOf(stock(cola), stock(beer)))
            assertEquals(
                listOf(70_000L, 5_600L),
                jdbc
                    .queryForList(
                        "select sum(amount) a, sum(coalesce(vat_amount,0)) v from folio_charges where type='SERVICE' and ref_id=?",
                        id,
                    ).single()
                    .let { listOf((it["a"] as Number).toLong(), (it["v"] as Number).toLong()) },
            )
            assertEquals("TASK_CANCEL_OWNED", call(post("$tasks/$taskId/cancel"), expected = 409)["code"].asText())
        }

        @Test fun `exempt and zero-rated orders stay distinct when VAT is enabled before delivery`() {
            val exempt = place(cola to 1)
            vat(10)
            deliver(exempt["taskId"].asText(), cashCollected = false)
            val exemptLine =
                jdbc.queryForMap(
                    "select ref_type,vat_percent,vat_amount,amount from folio_charges where type='SERVICE' and ref_id=?",
                    exempt["id"].asText(),
                )
            assertEquals("SERVICE_ORDER", exemptLine["ref_type"])
            assertEquals(null, exemptLine["vat_percent"])
            assertEquals(0L, exemptLine["vat_amount"])
            assertEquals(20_000L, exemptLine["amount"])
            vat(0)
            val zero = place(cola to 1)
            vat(10)
            deliver(zero["taskId"].asText(), cashCollected = false)
            val zeroLine =
                jdbc.queryForMap(
                    "select vat_percent,vat_amount from folio_charges where type='SERVICE' and ref_id=?",
                    zero["id"].asText(),
                )
            assertEquals(0, zeroLine["vat_percent"])
            assertEquals(0L, zeroLine["vat_amount"])
            assertTrue(call(get("$shop/orders"))["items"].all { it["total"].asLong() == 20_000L })
        }

        @Test fun `the goods return when the guest cancels the request or reception cancels the order`() {
            val first = place(cola to 1)
            assertEquals(2, stock(cola))
            assertEquals("cancelled_by_guest", call(post("$tasks/${first["taskId"].asText()}/cancel"))["status"].asText())
            val cancelled = call(get("$base/service-orders/${first["id"].asText()}"), clerk)
            assertEquals(
                listOf("CANCELLED", "Khách hủy yêu cầu"),
                listOf(cancelled["status"], cancelled["cancelReason"]).map { it.asText() },
            )
            assertEquals(3, stock(cola))
            // Once a housekeeper holds it only reception can cancel, which withdraws the task in the guest's case.
            val second = place(cola to 2)
            val taskId = second["taskId"].asText()
            call(post("$tasks/$taskId/claim"), maid)
            assertEquals("TASK_CANCEL_OWNED", call(post("$tasks/$taskId/cancel"), expected = 409)["code"].asText())
            val withdrawn = call(post("$base/service-orders/${second["id"].asText()}/cancel"), clerk, mapOf("reason" to "Hết đá"))
            assertEquals("CANCELLED", withdrawn["status"].asText())
            assertEquals(3, stock(cola))
            assertEquals(
                mapOf("status" to "cancelled_by_reception", "owner_staff_id" to "maid"),
                jdbc.queryForMap("select status,owner_staff_id from requests where id=?", taskId),
            )
            assertEquals(
                listOf("PI_ABORT"),
                jdbc.queryForList(
                    "select lifecycle from diflow_outbox where case_id=? and element_id='Task_PerformService' and lifecycle='PI_ABORT'",
                    String::class.java,
                    jdbc.queryForObject("select case_id from requests where id=?", String::class.java, taskId),
                ),
            )
            call(post("$tasks/$taskId/complete"), maid, expected = 409)
            assertEquals(
                ServiceOrder.TRANSITION,
                call(
                    post("$base/service-orders/${second["id"].asText()}/cancel"),
                    clerk,
                    mapOf("reason" to "Again"),
                    409,
                )["code"].asText(),
            )
        }

        @Test fun `reception closing the order's request cancels the order with its reason and returns the goods`() {
            staff("desk", listOf("task.task.read", "task.task.assign"), "manager")
            val order = place(cola to 2)
            val taskId = order["taskId"].asText()
            call(post("$tasks/$taskId/claim"), maid)
            val closed = call(post("$tasks/$taskId/close").param("reason", "Hết đá"), login("desk@example.test"))
            assertEquals("cancelled_by_reception", closed["status"].asText())
            val cancelled = call(get("$base/service-orders/${order["id"].asText()}"), clerk)
            assertEquals(listOf("CANCELLED", "Hết đá"), listOf(cancelled["status"], cancelled["cancelReason"]).map { it.asText() })
            assertEquals(3, stock(cola))
        }

        @Test fun `a guest orders only what is in stock, while in house and for their own stay`() {
            val short =
                call(
                    post("$shop/orders").header("Idempotency-Key", "short"),
                    body = order("ROOM", null, cola to 4, beer to 1),
                    expected = 409,
                )
            assertEquals("INVENTORY_ORDER_STOCK_SHORT", short["code"].asText())
            assertEquals("3", short["params"]["stock"].asText())
            val itemCode = jdbc.queryForObject("select code from catalog_items where id=?", String::class.java, cola)!!
            assertFalse(short.toString().contains(itemCode), "$short")
            assertEquals(
                listOf(3, 10, 0, 0),
                listOf(stock(cola), stock(beer), count("select count(*) from requests"), count("select count(*) from service_orders")),
            )
            val early = call(post("$shop/orders").header("Idempotency-Key", "early"), arriving, order("ROOM", null, cola to 1), 409)
            assertEquals("INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE", early["code"].asText())
            call(post("$shop/orders"), body = order("ROOM", null, cola to 1), expected = 400)
            call(post("$shop/orders").header("Idempotency-Key", "card"), body = order("CARD", null, cola to 1), expected = 400)
            call(post("$shop/orders").header("Idempotency-Key", "staff"), clerk, order("ROOM", null, cola to 1), 403)
            call(get("$shop/items"), null, expected = 401)
            jdbc.update("update catalog_items set is_active=false where id=?", beer)
            assertEquals(listOf("Cola"), call(get("$shop/items"))["items"].map { it["name"].asText() })
            // Each guest sees only the orders of their own stay.
            place(cola to 1)
            assertEquals(0, call(get("$shop/orders"), arriving)["items"].size())
            assertEquals(1, call(get("$shop/orders"))["items"].size())
        }

        @Test fun `client retry key cannot consume the internal guest cash receipt`() {
            val placed =
                call(
                    post("$shop/orders").header("Idempotency-Key", "namespace-order"),
                    body = order("CASH", null, cola to 1),
                    expected = 201,
                )
            val id = placed["id"].asText()
            val taskId = placed["taskId"].asText()
            call(post("$tasks/$taskId/claim"), maid)
            evidence(taskId)
            call(post("$tasks/$taskId/complete").param("cashCollected", "true"), maid)
            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            val paymentPath = "/api/billing/accommodations/$HOTEL/bookings/bk-in/payments"
            val body = mapOf("method" to "CASH", "amount" to 20000, "reference" to placed["code"].asText())
            val manual = call(post(paymentPath).header("Idempotency-Key", "guest-cash:$id"), clerk, body, 201)
            val received = call(post("$base/service-orders/$id/cash-received"), clerk)
            val internalId = received["cash"]["paymentId"].asText()
            assertFalse(manual["payment"]["id"].asText() == internalId)
            assertEquals(2, count("select count(*) from payments"))
            assertEquals(2, count("select count(*) from cash_entries where ref_type='PAYMENT'"))
            assertEquals(
                "INTERNAL",
                jdbc.queryForObject("select idempotency_source from payments where id=?", String::class.java, internalId),
            )
            assertEquals(
                "CLIENT",
                jdbc.queryForObject(
                    "select idempotency_source from payments where id=?",
                    String::class.java,
                    manual["payment"]["id"].asText(),
                ),
            )
            val replay = call(post(paymentPath).header("Idempotency-Key", "guest-cash:$id"), clerk, body, 201)
            assertEquals(manual["payment"]["id"].asText(), replay["payment"]["id"].asText())
            assertEquals(2, count("select count(*) from payments"))
        }

        @Test fun `the cash a housekeeper collects waits for reception and blocks the checkout until received`() {
            val placed = call(post("$shop/orders").header("Idempotency-Key", "cash"), body = order("CASH", null, cola to 1), expected = 201)
            val id = placed["id"].asText()
            val taskId = placed["taskId"].asText()
            call(post("$tasks/$taskId/claim"), maid)
            // No photo is attached: the cash answer alone decides whether the delivery can complete.
            // Without the answer nothing is delivered: the task stays claimed and the folio is untouched.
            val asked = call(post("$tasks/$taskId/complete"), maid, expected = 409)
            assertEquals(
                listOf("INVENTORY_ORDER_CASH_ANSWER_REQUIRED", "20000"),
                listOf(asked["code"], asked["params"]["total"]).map { it.asText() },
            )
            assertEquals("claimed", jdbc.queryForObject("select status from requests where id=?", String::class.java, taskId))
            assertEquals(0, count("select count(*) from folio_charges where type='SERVICE'"))
            call(post("$tasks/$taskId/complete").param("cashCollected", "true"), maid)
            val held = call(get("$base/service-orders/guest-cash"), clerk).single()
            assertEquals(
                listOf(id, placed["code"].asText(), "bk-in", "BK-IN", "room-1", "maid", "maid", "20000"),
                listOf(
                    "orderId",
                    "orderCode",
                    "bookingId",
                    "bookingCode",
                    "roomId",
                    "staffId",
                    "staffName",
                    "amount",
                ).map { held[it].asText() },
            )
            assertEquals(1, call(get("$base/service-orders/guest-cash?bookingId=bk-in"), clerk).size())
            assertEquals(0, call(get("$base/service-orders/guest-cash?bookingId=bk-conf"), clerk).size())
            assertEquals(
                id,
                call(get("$base/service-orders/guest-cash").param("bookingId", "bk-in").param("reservationId", "stay"), clerk)
                    .single()["orderId"]
                    .asText(),
            )
            assertEquals(
                0,
                call(get("$base/service-orders/guest-cash").param("bookingId", "bk-in").param("reservationId", "arrival"), clerk).size(),
            )
            val order = call(get("$base/service-orders/$id"), clerk)
            assertEquals(listOf("maid", "20000"), listOf(order["cash"]["collectedBy"], order["cash"]["amount"]).map { it.asText() })
            assertTrue(order["cash"]["paymentId"].isNull)
            val cancel = call(post("$base/service-orders/$id/cancel"), clerk, mapOf("reason" to "Nhầm"), 409)
            assertEquals("INVENTORY_ORDER_CASH_PENDING", cancel["code"].asText())
            // Checkout waits for that cash: the folio does not hold it yet. The clerk lacks billing.folio.read, so it learns
            // who holds the cash but not how much (decision I9).
            val stays = "/api/booking/accommodations/$HOTEL/bookings/bk-in/checkout"
            call(post("$stays/initiate"), clerk)
            staff("cashier", listOf("booking.stay.check_out", "billing.folio.read"))
            val cashier = login("cashier@example.test")
            for (step in listOf("key-returned", "finalize")) {
                val blocked = call(post("$stays/$step"), clerk, expected = 409)
                assertEquals(
                    listOf("BOOKING_CHECKOUT_CASH_PENDING", "maid"),
                    listOf(blocked["code"], blocked["params"]["staffNames"]).map { it.asText() },
                )
                assertTrue(blocked["params"].path("amount").isMissingNode)
                assertEquals(20_000, call(post("$stays/$step"), cashier, expected = 409)["params"]["amount"].asLong())
            }
            // Reception takes the cash into its open cash shift.
            val closed = call(post("$base/service-orders/$id/cash-received"), clerk, expected = 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", closed["code"].asText())
            assertEquals(0, count("select count(*) from hotel_audit_events where action_code='service.cash_received'"))
            call(post("/api/finance/accommodations/$HOTEL/cash-shifts"), clerk, mapOf("openingCash" to 0), 201)
            // Reject only the audit insert: payment, cash entry and the receipt state must roll back together.
            jdbc.execute(
                "alter table hotel_audit_events add constraint test_reject_cash_audit check (action_code <> 'service.cash_received')",
            )
            try {
                call(post("$base/service-orders/$id/cash-received"), clerk, expected = 409)
                assertEquals(0, count("select count(*) from payments"))
                assertEquals(0, count("select count(*) from cash_entries where ref_type='PAYMENT'"))
                assertTrue(call(get("$base/service-orders/$id"), clerk)["cash"]["paymentId"].isNull)
            } finally {
                jdbc.execute("alter table hotel_audit_events drop constraint test_reject_cash_audit")
            }
            val received = call(post("$base/service-orders/$id/cash-received"), clerk)
            val paymentId = received["cash"]["paymentId"].asText()
            assertEquals(
                mapOf("method" to "CASH", "amount" to 20_000L, "reference" to placed["code"].asText()),
                jdbc.queryForMap("select method,amount,reference from payments where id=?", paymentId),
            )
            val receiptAudit =
                jdbc.queryForMap(
                    "select id, actor_type, actor_id, details->>'amount' as amount, details->>'collectedBy' as collector " +
                        "from hotel_audit_events where action_code='service.cash_received' and target_id=?",
                    id,
                )
            assertEquals("STAFF", receiptAudit["actor_type"])
            assertEquals("clerk", receiptAudit["actor_id"])
            assertEquals("maid", receiptAudit["collector"])
            assertEquals("20000", receiptAudit["amount"])
            assertEquals(
                1,
                count(
                    "select count(*) from hotel_audit_event_links where event_id='${receiptAudit["id"]}' and entity_type='room' and entity_id='room-1'",
                ),
            )
            assertEquals(
                1,
                count(
                    "select count(*) from hotel_audit_event_links where event_id='${receiptAudit["id"]}' and entity_type='payment' and entity_id='$paymentId'",
                ),
            )
            assertEquals(
                0,
                count("select count(*) from hotel_audit_events where action_code='billing.payment.recorded' and target_id='$paymentId'"),
            )
            val again = call(post("$base/service-orders/$id/cash-received"), clerk, expected = 409)
            assertEquals("INVENTORY_ORDER_CASH_NOT_PENDING", again["code"].asText())
            assertEquals(1, count("select count(*) from hotel_audit_events where action_code='service.cash_received' and target_id='$id'"))
            assertEquals(1, count("select count(*) from payments"))
            assertEquals(0, call(get("$base/service-orders/guest-cash"), clerk).size())
            assertFalse(call(post("$stays/key-returned"), clerk, expected = 409)["code"].asText() == "BOOKING_CHECKOUT_CASH_PENDING")
            // A guest who did not pay leaves it on the folio, nothing waits for reception.
            val unpaid =
                call(post("$shop/orders").header("Idempotency-Key", "unpaid"), body = order("CASH", null, cola to 1), expected = 201)
            deliver(unpaid["taskId"].asText(), cashCollected = false)
            assertTrue(call(get("$base/service-orders/${unpaid["id"].asText()}"), clerk)["cash"].isNull)
            assertEquals(0, call(get("$base/service-orders/guest-cash"), clerk).size())
        }

        @Test fun `an order not yet served or cancelled blocks the key return and the checkout`() {
            BookedRoomFixtures.link(jdbc, HOTEL, "bk-in", "stay")
            val guestOrder = place(cola to 1)
            val deskOrder =
                call(
                    post("$base/service-orders"),
                    clerk,
                    mapOf("type" to "FNB", "bookingId" to "bk-in", "items" to listOf(line(beer, 1))),
                    201,
                )
            val stays = "/api/booking/accommodations/$HOTEL/bookings/bk-in/checkout"
            call(post("$stays/initiate"), clerk)
            val codes = listOf(guestOrder, deskOrder).joinToString(", ") { it["code"].asText() }
            for (step in listOf("key-returned", "finalize")) {
                val blocked = call(post("$stays/$step"), clerk, expected = 409)
                assertEquals(
                    listOf("BOOKING_CHECKOUT_OPEN_ROOM_ORDERS", "2", codes),
                    listOf(blocked["code"], blocked["params"]["count"], blocked["params"]["orderCodes"]).map { it.asText() },
                )
            }
            // Delivered or cancelled orders no longer hold the checkout.
            deliver(guestOrder["taskId"].asText())
            call(post("$base/service-orders/${deskOrder["id"].asText()}/cancel"), clerk, mapOf("reason" to "Khách đổi ý"))
            assertFalse(call(post("$stays/key-returned"), clerk, expected = 409)["code"].asText() == "BOOKING_CHECKOUT_OPEN_ROOM_ORDERS")
            assertEquals("CHECKED_IN", jdbc.queryForObject("select status from bookings where id='bk-in'", String::class.java))
        }

        @Test fun `one room leaving alone waits only for its own guest's open orders and cash`() {
            BookedRoomFixtures.link(jdbc, HOTEL, "bk-in", "stay")
            // Placed before the second room came, a desk order of the booking belongs to no room's stay: it waits for the
            // booking checkout only.
            call(post("$base/service-orders"), clerk, mapOf("type" to "FNB", "bookingId" to "bk-in", "items" to listOf(line(beer, 1))), 201)
            // B81: bk-in holds a second in-house room whose guest ordered nothing.
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values ('dirty',?,'DIRTY','Dirty',now(),now())",
                HOTEL,
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('room-3',?,'ROOM-3','double','floor','ready',now(),now())",
                HOTEL,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "select stay_kind,'stay-b',accommodation_id,booking_id,'room-3',room_type_id,rate_plan,base_amount,room_total,status," +
                    "'STAYB000',starts_at,expires_at,checked_in_at,now(),now() from reservations where id='stay'",
            )
            BookedRoomFixtures.link(jdbc, HOTEL, "bk-in", "stay-b")
            val cash =
                call(post("$shop/orders").header("Idempotency-Key", "b81-cash"), body = order("CASH", null, cola to 1), expected = 201)
            val open = place(beer to 1)
            val rooms = "/api/booking/accommodations/$HOTEL/bookings/bk-in/rooms"
            val leave = mapOf("confirmEarlyDeparture" to true)
            val orders = call(post("$rooms/stay/check-out"), clerk, leave, 409)
            assertEquals(
                listOf("BOOKING_CHECKOUT_OPEN_ROOM_ORDERS", "2", listOf(cash, open).joinToString(", ") { it["code"].asText() }),
                listOf(orders["code"], orders["params"]["count"], orders["params"]["orderCodes"]).map { it.asText() },
            )
            deliver(cash["taskId"].asText(), cashCollected = true)
            call(post("$base/service-orders/${open["id"].asText()}/cancel"), clerk, mapOf("reason" to "Khách đổi ý"))
            val held = call(post("$rooms/stay/check-out"), clerk, leave, 409)
            assertEquals(
                listOf("BOOKING_CHECKOUT_CASH_PENDING", "maid"),
                listOf(held["code"], held["params"]["staffNames"]).map { it.asText() },
            )
            assertTrue(held["params"].path("amount").isMissingNode)
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id='stay'", String::class.java))

            // The other room leaves although the booking still holds an open desk order and the first guest's cash.
            val left = call(post("$rooms/stay-b/check-out"), clerk, leave)
            assertEquals("CHECKED_OUT", left["rooms"].first { it["id"].asText() == "stay-b" }["status"].asText())
            assertEquals("CHECKED_IN", left["status"].asText())
        }

        @Test fun `a delivery after checkout is refused until reception cancels the order`() {
            val placed = place(cola to 1)
            val taskId = placed["taskId"].asText()
            call(post("$tasks/$taskId/claim"), maid)
            evidence(taskId)
            jdbc.update("update bookings set status='CHECKED_OUT',checked_out_at=now() where id='bk-in'")
            assertEquals(
                "INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE",
                call(post("$tasks/$taskId/complete"), maid, expected = 409)["code"].asText(),
            )
            assertEquals("claimed", jdbc.queryForObject("select status from requests where id=?", String::class.java, taskId))
            assertEquals(
                listOf("NEW", 2),
                listOf(call(get("$base/service-orders/${placed["id"].asText()}"), clerk)["status"].asText(), stock(cola)),
            )
            call(post("$base/service-orders/${placed["id"].asText()}/cancel"), clerk, mapOf("reason" to "Khách đã trả phòng"))
            assertEquals(3, stock(cola))
            assertEquals(
                "cancelled_by_reception",
                jdbc.queryForObject("select status from requests where id=?", String::class.java, taskId),
            )
        }

        private fun place(vararg items: Pair<String, Int>): JsonNode =
            call(
                post("$shop/orders").header("Idempotency-Key", "order-${count("select count(*) from service_orders")}"),
                body = order("ROOM", null, *items),
                expected = 201,
            )

        /** Every guest order runs in its own guest service request case, as the PWA opens one per request. */
        private fun order(
            settlement: String,
            note: String?,
            vararg items: Pair<String, Int>,
        ): Map<String, Any?> {
            val case = call(post("/api/analytic/accommodations/$HOTEL/guest-service-requests"), expected = 201)
            return mapOf(
                "settlement" to settlement,
                "note" to note,
                "items" to items.map { (id, qty) -> line(id, qty) },
                "processId" to case["processId"].asText(),
                "processVersion" to case["processVersion"].asInt(),
                "caseId" to case["caseId"].asText(),
            )
        }

        private fun deliver(
            taskId: String,
            cashCollected: Boolean? = null,
        ) {
            call(post("$tasks/$taskId/claim"), maid)
            evidence(taskId)
            val complete = post("$tasks/$taskId/complete")
            cashCollected?.let { complete.param("cashCollected", it.toString()) }
            assertEquals("completed", call(complete, maid)["status"].asText())
        }

        private fun evidence(taskId: String) {
            val pixel = requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")).use { it.readBytes() }
            val file = MockMultipartFile("file", "evidence.png", "image/png", pixel)
            call(multipart("$tasks/$taskId/attachments").file(file).param("purpose", "evidence"), maid, expected = 201)
        }

        private fun goods(
            name: String,
            stock: Int,
            price: Long,
            lowThreshold: Int = 0,
        ): String {
            val item =
                mapOf(
                    "name" to name,
                    "type" to "GOODS",
                    "group" to "FNB",
                    "unit" to "lon",
                    "price" to price,
                    "lowThreshold" to lowThreshold,
                )
            val id = call(post("$base/items"), keeper, item, 201)["id"].asText()
            val receipt = mapOf("type" to "IN", "lines" to listOf(line(id, stock) + ("unitCost" to 0)))
            val document = call(post("$base/documents"), keeper, receipt, 201)["id"].asText()
            call(post("$base/documents/$document/post"), keeper)
            return id
        }

        private fun line(
            itemId: String,
            qty: Int,
        ) = mapOf("itemId" to itemId, "qty" to qty)

        private fun vat(percent: Int) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('policy-tax.vat',?,'tax.vat',cast(? as jsonb),now(),now()) " +
                    "on conflict (id) do update set value=excluded.value, updated_at=excluded.updated_at",
                HOTEL,
                "{\"enabled\":true,\"percent\":$percent}",
            )
        }

        private fun stock(itemId: String) = jdbc.queryForObject("select stock from catalog_items where id=?", Int::class.java, itemId)

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)

        /** A booking holding one room; an in-house stay has its room, code and arrival. */
        private fun stay(
            bookingId: String,
            status: String,
            reservationId: String,
            roomId: String,
            stayStatus: String,
        ) {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values (?,?,?,'double','floor','ready',now(),now())",
                roomId,
                HOTEL,
                roomId.uppercase(),
            )
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,?,?,'guest','DIRECT',?,?,?,?,'OWNER','owner-a',now(),now())",
                bookingId,
                HOTEL,
                bookingId.uppercase(),
                status,
                Timestamp.from(START.minus(Duration.ofHours(1))),
                Timestamp.from(START.plus(Duration.ofDays(2))),
                if (status == "CHECKED_IN") Timestamp.from(START) else null,
            )
            val inHouse = stayStatus == "IN_HOUSE"
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "values ('BOOKING',?,?,?,?,'double','DAY',500000,500000,?,?,?,?,?,now(),now())",
                reservationId,
                HOTEL,
                bookingId,
                roomId,
                stayStatus,
                reservationId.uppercase().padEnd(8, '0').take(8),
                Timestamp.from(START.minus(Duration.ofHours(1))),
                Timestamp.from(START.plus(Duration.ofDays(2))),
                if (inHouse) Timestamp.from(START) else null,
            )
        }

        private fun staff(
            id: String,
            permissions: List<String>,
            role: String? = null,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) values (?,?,?,?,true,now(),now())",
                id,
                HOTEL,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,?,?,now(),now())",
                id,
                HOTEL,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,?,0,now(),now())",
                id,
                HOTEL,
            )
            role?.let {
                jdbc.update(
                    "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,?,?)",
                    id,
                    HOTEL,
                    it,
                )
            }
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,?,?)",
                    id,
                    HOTEL,
                    permission,
                )
            }
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String? = guest,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun login(email: String): String {
            val credentials = mapOf("type" to "STAFF", "email" to email, "password" to "correct-password-123", "accommodationId" to HOTEL)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }
    }
