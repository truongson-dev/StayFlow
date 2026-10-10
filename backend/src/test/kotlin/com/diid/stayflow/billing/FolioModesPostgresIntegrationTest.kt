package com.diid.stayflow.billing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.OpenReservationFolioCommand
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.einvoice.application.port.inbound.ProcessReservationCheckoutDraftsUseCase
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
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
import org.springframework.dao.DataAccessException
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.nio.file.Files
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64

/** Every path that moves a group's money between folios, on the real ledger, with the booking's totals held before and after. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(FolioModesPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class FolioModesPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: CapturedVerificationEmail,
        private val clock: TestClock,
        private val markNoShows: MarkNoShowBookingsUseCase,
        private val openFolio: OpenReservationFolioUseCase,
        private val processInvoices: ProcessReservationCheckoutDraftsUseCase,
    ) {
        companion object {
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private const val BOOKING = "/api/booking/accommodations/hotel-a"
            private const val BILLING = "/api/billing/accommodations/hotel-a"
            private const val INVOICES = "/api/einvoice/accommodations/hotel-a/invoices"
            private const val INVENTORY = "/api/inventory/accommodations/hotel-a"
            private const val FINANCE = "/api/finance/accommodations/hotel-a"
            private val media = Files.createTempDirectory("folio-modes-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { key(1) }
                registry.add("authentication.guest-access-key") { key(2) }
                registry.add("reservation.guest-access-key") { key(2) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { key(3) }
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") { key(4) }
                registry.add("guest.identity-hash-key") { key(5) }
                registry.add("task.media.root") { media.toString() }
            }

            @JvmStatic @AfterAll
            fun removeOwnedMedia() {
                Files.walk(media).use { paths -> paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists) }
            }

            private fun key(value: Int) = Base64.getEncoder().encodeToString(ByteArray(32) { value.toByte() })
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun folioModesClock() = TestClock()
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        private lateinit var owner: String

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('owner-a','owner-a@example.test',?,'Owner',true,now(),now())",
                LoginIdentityFixture.forEmail(jdbc, "owner-a@example.test", hash),
            )
            jdbc.execute(
                """
                insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at)
                    values ('hotel-a','owner-a','Hotel','FOLIO','test','active','StayFlow',now(),now());
                insert into floors(id,accommodation_id,code,name,created_at,updated_at)
                    values ('floor','hotel-a','F1','Floor 1',now(),now());
                insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at)
                    values ('ready','hotel-a','READY','READY',now(),now()),('occupied','hotel-a','OCCUPIED','OCCUPIED',now(),now()),
                        ('dirty','hotel-a','DIRTY','DIRTY',now(),now()),('maintenance','hotel-a','MAINTENANCE','MAINTENANCE',now(),now());
                insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,
                    created_at,updated_at) values ('std','hotel-a','STD','Standard',1,0,2,1,now(),now()),
                    ('big','hotel-a','BIG','Big',1,0,2,1,now(),now());
                insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour,
                    price_overnight,created_at,updated_at)
                    values ('rate-std','hotel-a','std',500000,100000,50000,300000,now(),now()),
                        ('rate-big','hotel-a','big',1000000,100000,50000,300000,now(),now());
                insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at)
                    values ('r101','hotel-a','101','std','floor','ready',now(),now()),
                        ('r102','hotel-a','102','std','floor','ready',now(),now()),
                        ('r103','hotel-a','103','big','floor','ready',now(),now()),
                        ('r104','hotel-a','104','big','floor','ready',now(),now()),
                        ('r105','hotel-a','105','std','floor','ready',now(),now());
                """.trimIndent(),
            )
            GuestFixtures.insert(jdbc, "guest", "hotel-a", "G-FOLIO", "Group booker", phone = "0909999999")
            policy("stay.check_in_out", """{"checkIn":"10:00","checkOut":"10:00"}""")
            policy("finance.cash_shift_mode", """{"mode":"DAILY","businessDayClosesAt":"06:00"}""")
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login()
        }

        @Test fun `a group paying together keeps one folio through every check-in and the lock is set at the first`() {
            val group = group("r101", "r102")
            pay(group, 300_000, "deposit")
            val before = money(group)
            assertNull(lockedAt(group))
            checkIn(group, "r101")
            assertNotNull(lockedAt(group))
            checkIn(group, "r102")
            val view = folios(group)
            assertEquals("SHARED_ALL", view["mode"].asText())
            assertEquals(1, view["folios"].size())
            assertEquals(2, view["folios"][0]["rooms"].size())
            assertEquals(before, money(group))
            assertEquals(0, count("folio_transfers"))
        }

        @Test fun `one room never asks for a mode and stays on its folio`() {
            val group = group("r101")
            checkIn(group, "r101", "SEPARATE")
            assertEquals(1, folios(group)["folios"].size())
            assertEquals("SHARED_ALL", folios(group)["mode"].asText())
        }

        @Test fun `tra rieng splits a group deposit by room price with the remainder on the last room`() {
            val group = group("r101", "r103")
            // Rooms booked together fall back on their ids for an order; this one is last on purpose.
            jdbc.update("update reservations set created_at=created_at+interval '1 second' where id=?", group.room("r103"))
            val deposit = pay(group, 300_001, "deposit")
            val before = money(group)
            checkIn(group, "r101", "SEPARATE")
            val view = folios(group)
            assertEquals("SEPARATE", view["mode"].asText())
            assertEquals(2, view["folios"].size())
            val small = cover(group, group.room("r101"))
            val large = cover(group, group.room("r103"))
            assertEquals(100_000, small["paid"].asLong())
            assertEquals(200_001, large["paid"].asLong())
            assertEquals(before, money(group))
            assertEquals(
                listOf(
                    mapOf(
                        "payment_id" to deposit,
                        "from_folio_id" to large["id"].asText(),
                        "to_folio_id" to small["id"].asText(),
                        "amount" to 100_000L,
                    ),
                ),
                jdbc.queryForList("select payment_id,from_folio_id,to_folio_id,amount from folio_transfers"),
            )
            assertEquals(deposit, small["transfers"].single()["paymentId"].asText())
            // A transfer is no money movement: the book still holds one receipt on the folio that took it.
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(large["id"].asText(), jdbc.queryForObject("select folio_id from payments", String::class.java))
        }

        @Test fun `money labelled for one room goes wholly to that room and money for the group is split`() {
            val group = group("r101", "r102")
            val first = folios(group)["folios"][0]["folio"]["id"].asText()
            val room = group.room("r101")
            call(
                post("$BILLING/folios/$first/payments?reservationId=$room").header("Idempotency-Key", "labelled"),
                mapOf("amount" to 250_000, "method" to "CARD"),
                201,
            )
            pay(group, 100_000, "for-group")
            val before = money(group)
            checkIn(group, "r102", "SEPARATE")
            assertEquals(300_000, cover(group, room)["paid"].asLong())
            assertEquals(50_000, cover(group, group.room("r102"))["paid"].asLong())
            assertEquals(before, money(group))
        }

        @Test fun `tra chung luu tru keeps stay money shared and sends services to each room's own folio`() {
            val group = group("r101", "r102")
            pay(group, 300_000, "deposit")
            val before = money(group)
            checkIn(group, "r101", "SHARED_STAY")
            checkIn(group, "r102")
            val view = folios(group)
            assertEquals("SHARED_STAY", view["mode"].asText())
            assertEquals(3, view["folios"].size())
            assertEquals(before, money(group))
            val shared = cover(group, group.room("r101"), "STAY")
            assertEquals(shared["id"], cover(group, group.room("r102"), "STAY")["id"])
            assertEquals(300_000, shared["paid"].asLong())
            assertEquals(0, count("folio_transfers"))

            val item = goods()
            order(group.room("r101"), item)
            val own = cover(group, group.room("r101"), "SERVICE")
            assertTrue(own["id"] != shared["id"])
            assertEquals(1, own["charges"].size())
            assertEquals("SERVICE", own["charges"][0]["type"].asText())
            assertEquals(0, cover(group, group.room("r102"), "SERVICE")["charges"].size())
            assertEquals(before.total, money(group).total - own["total"].asLong())
        }

        @Test fun `reversing the only checked-in room puts the group back on one folio and a new mode can be cut`() {
            val group = group("r101", "r103")
            pay(group, 300_000, "deposit")
            val before = money(group)
            clock.now = START.plusSeconds(60)
            checkIn(group, "r101", "SEPARATE")
            assertEquals(2, folios(group)["folios"].size())
            reverse(group, "r101")
            assertNull(lockedAt(group))
            val view = folios(group)
            assertEquals("SHARED_ALL", view["mode"].asText())
            assertEquals(1, view["folios"].size())
            assertEquals(before, money(group))
            assertEquals(300_000, view["folios"][0]["folio"]["paid"].asLong())

            checkIn(group, "r103", "SHARED_STAY")
            assertEquals("SHARED_STAY", folios(group)["mode"].asText())
            assertEquals(before, money(group))
        }

        @Test fun `reversing one of two checked-in rooms leaves the group's shape alone`() {
            val group = group("r101", "r103")
            pay(group, 300_000, "deposit")
            val before = money(group)
            clock.now = START.plusSeconds(60)
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r103")
            reverse(group, "r103")
            assertNotNull(lockedAt(group))
            assertEquals("SEPARATE", folios(group)["mode"].asText())
            assertEquals(before, money(group))
        }

        @Test fun `the transfer ledger is immutable`() {
            val group = group("r101", "r102")
            pay(group, 300_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            assertThrows(DataAccessException::class.java) { jdbc.update("update folio_transfers set amount=1") }
            assertThrows(DataAccessException::class.java) { jdbc.update("delete from folio_transfers") }
        }

        @Test fun `a room added before the first check-in joins the one folio`() {
            val group = group("r101", "r102")
            pay(group, 300_000, "deposit")
            val paid = money(group).paid
            val kept = group.rooms.values.map { mapOf("bookingRoomId" to it) }
            val updated =
                call(
                    patch("$BOOKING/bookings/${group.id}"),
                    mapOf("version" to version(group), "rooms" to kept + mapOf("roomTypeId" to "std", "roomId" to "r105")),
                )
            val added = updated["rooms"].map { it["id"].asText() }.single { it !in group.rooms.values }
            val view = folios(group)
            assertEquals("SHARED_ALL", view["mode"].asText())
            assertEquals(1, view["folios"].size())
            assertEquals(paid, money(group).paid)
            assertTrue(cover(group, added)["charges"].any { it["type"].asText() == "ROOM" })
        }

        @Test fun `a service order on a group names a room and a single-room booking does not have to`() {
            val item = goods()
            val group = group("r101", "r102")
            checkIn(group, "r101")
            val (status, refused) =
                response(
                    post("$INVENTORY/service-orders").header("Idempotency-Key", "no-room"),
                    mapOf(
                        "type" to "FNB",
                        "bookingId" to group.id,
                        "serveNow" to true,
                        "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
                    ),
                )
            assertEquals(409, status)
            assertEquals("BILLING_ORDER_ROOM_REQUIRED", refused["code"].asText())

            val single = group("r103")
            checkIn(single, "r103")
            call(
                post("$INVENTORY/service-orders").header("Idempotency-Key", "one-room"),
                mapOf(
                    "type" to "FNB",
                    "bookingId" to single.id,
                    "serveNow" to true,
                    "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
                ),
                201,
            )
        }

        @Test fun `the booking route refuses to guess between folios`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SEPARATE")
            val (status, refused) =
                response(
                    post("$BILLING/bookings/${group.id}/payments").header("Idempotency-Key", "ambiguous"),
                    mapOf("amount" to 1_000, "method" to "CARD"),
                )
            assertEquals(409, status)
            assertEquals("BILLING_FOLIO_REQUIRED", refused["code"].asText())
            assertEquals(0, count("payments"))
        }

        @Test fun `a no-show room that pays alone keeps what its own folio holds and closes with the group`() {
            val group = group("r101", "r102")
            pay(group, 600_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            val own = cover(group, group.room("r101"))["id"].asText()
            val alone = cover(group, group.room("r102"))["id"].asText()
            call(
                post("$BILLING/folios/$own/payments").header("Idempotency-Key", "paid-ahead"),
                mapOf("amount" to 500_000, "method" to "CARD"),
                201,
            )
            val paid = money(group).paid
            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(1, markNoShows.execute())
            owner = login()
            val left = cover(group, group.room("r102"))
            assertEquals(alone, left["id"].asText())
            assertEquals(300_000, left["total"].asLong())
            assertEquals(0, left["balance"].asLong())
            assertEquals(-300_000, cover(group, group.room("r101"))["balance"].asLong())
            assertEquals(paid, money(group).paid)
            assertEquals(800_000, money(group).total)
            assertEquals("SEPARATE", folios(group)["mode"].asText())

            call(
                post("$BILLING/folios/$own/refunds").header("Idempotency-Key", "back"),
                mapOf("amount" to 300_000, "method" to "CARD", "reason" to "Return excess"),
                201,
            )
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            assertEquals(
                listOf("CLOSED"),
                jdbc.queryForList("select distinct status from folios where booking_id=?", String::class.java, group.id),
            )
        }

        @Test fun `the first check-in fixes the shape and a later one cannot change it`() {
            val group = group("r101", "r102")
            pay(group, 400_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            val cut = folios(group)
            checkIn(group, "r102", "SHARED_ALL")
            val after = folios(group)
            assertEquals("SEPARATE", after["mode"].asText())
            assertEquals(
                cut["folios"].map { it["folio"]["id"].asText() }.toSet(),
                after["folios"].map { it["folio"]["id"].asText() }.toSet(),
            )
            assertEquals(1, count("folio_transfers"))
        }

        @Test fun `a room that joins a group paying separately gets its own folio`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SEPARATE")
            val before = money(group)
            val joined = joinRoom(group, "r105")
            val view = folios(group)
            assertEquals("SEPARATE", view["mode"].asText())
            assertEquals(3, view["folios"].size())
            val own = view["folios"].single { it["folio"]["id"].asText() == cover(group, joined)["id"].asText() }
            assertEquals(listOf(joined), own["rooms"].map { it["reservationId"].asText() })
            assertEquals(cover(group, joined)["id"], cover(group, joined, "SERVICE")["id"])
            assertEquals(before, money(group))
        }

        @Test fun `a room that joins a group sharing the stay takes the shared folio and its own for services`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SHARED_STAY")
            val shared = cover(group, group.room("r101"))["id"].asText()
            val before = money(group)
            val joined = joinRoom(group, "r105")
            val view = folios(group)
            assertEquals("SHARED_STAY", view["mode"].asText())
            assertEquals(4, view["folios"].size())
            assertEquals(shared, cover(group, joined)["id"].asText())
            val own = cover(group, joined, "SERVICE")["id"].asText()
            assertTrue(own != shared)
            assertEquals(1, view["folios"].single { it["folio"]["id"].asText() == own }["rooms"].size())
            assertEquals(before, money(group))
        }

        @Test fun `a refund of transferred money traces its source and leaves the cash book exact`() {
            val group = group("r101", "r102")
            pay(group, 2_000_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            val folio = cover(group, group.room("r101"))
            val paid = folio["paid"].asLong()
            val total = folio["total"].asLong()
            val before = money(group)
            val own = folio["id"].asText()
            call(
                post("$BILLING/folios/$own/refunds").header("Idempotency-Key", "back"),
                mapOf("amount" to paid - total, "method" to "CARD", "reason" to "Return excess"),
                201,
            )
            val after = money(group)
            assertEquals(0, cover(group, group.room("r101"))["balance"].asLong())
            assertEquals(before.total, after.total)
            assertEquals(before.paid - (paid - total), after.paid)
            assertEquals(before.cash - (paid - total), after.cash)
            assertEquals(own, jdbc.queryForObject("select folio_id from payments where kind='REFUND'", String::class.java))
        }

        @Test fun `a refund of collected on-account money reaches its receivable through the transfer row's payment`() {
            val group = group("r101", "r102", source = "AGODA")
            val credited = onAccount(group)
            val source = credited["id"].asText()
            val debt = credited["debtId"].asText()
            call(
                post("$FINANCE/debts/$debt/settlements").header("Idempotency-Key", "collect"),
                mapOf("amount" to 100_000, "method" to "BANK_TRANSFER"),
                201,
            )
            checkIn(group, "r101", "SEPARATE")
            val own = cover(group, group.room("r101"))["id"].asText()
            call(
                post("$BILLING/folios/$own/adjustments").header("Idempotency-Key", "less"),
                mapOf("amount" to -100_000, "reason" to "Goodwill"),
                201,
            )
            val refundable = cover(group, group.room("r101"))["settledReceivableRefundSources"]
            assertEquals(source, refundable.single()["sourcePaymentId"].asText())
            call(
                post("$BILLING/folios/$own/refunds").header("Idempotency-Key", "paid-back"),
                mapOf("amount" to 100_000, "method" to "BANK_TRANSFER", "reason" to "Return excess", "sourcePaymentId" to source),
                201,
            )
            assertEquals(0, cover(group, group.room("r101"))["balance"].asLong())
            assertEquals(1, count("debt_refunds"))
            assertEquals(0L, money(group).cash)
        }

        @Test fun `an on-account deposit keeps its receivable when its money moves to a room's folio`() {
            val group = group("r101", "r102", source = "AGODA")
            onAccount(group)
            val before = money(group)
            val debts = jdbc.queryForList("select id,total,settled from debts order by id")
            checkIn(group, "r101", "SEPARATE")
            assertEquals(before, money(group))
            assertEquals(debts, jdbc.queryForList("select id,total,settled from debts order by id"))
            assertEquals(0, cover(group, group.room("r101"))["balance"].asLong())
            assertEquals(0, cover(group, group.room("r102"))["balance"].asLong())
        }

        @Test fun `tra rieng settles each room on its own folio and one room's debt never holds the other`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r102")
            val own = cover(group, group.room("r101"))
            assertEquals("PAYMENT_REQUIRED", checkOut(group, "r101"))
            call(
                post("$BILLING/folios/${own["id"].asText()}/payments").header("Idempotency-Key", "own"),
                mapOf("amount" to own["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals("CHECKED_OUT", checkOut(group, "r101", first = false))
            assertEquals("CLOSED", cover(group, group.room("r101"))["status"].asText())
            assertEquals("OPEN", cover(group, group.room("r102"))["status"].asText())
        }

        @Test fun `the room departure route settles a room that pays alone and leaves a shared folio to the group`() {
            val separate = group("r101", "r102")
            checkIn(separate, "r101", "SEPARATE")
            checkIn(separate, "r102")
            val leave = "$BOOKING/bookings/${separate.id}/rooms/${separate.room("r101")}/check-out"
            val (refused, reason) = response(post(leave), mapOf("confirmEarlyDeparture" to true))
            assertEquals(409, refused)
            assertEquals("BILLING_RESERVATION_UNSETTLED", reason["code"].asText())
            val own = cover(separate, separate.room("r101"))
            call(
                post("$BILLING/folios/${own["id"].asText()}/payments").header("Idempotency-Key", "own"),
                mapOf("amount" to own["balance"].asLong(), "method" to "CARD"),
                201,
            )
            call(post(leave), mapOf("confirmEarlyDeparture" to true))
            assertEquals("CLOSED", cover(separate, separate.room("r101"))["status"].asText())

            val shared = group("r103", "r104")
            checkIn(shared, "r103")
            checkIn(shared, "r104")
            call(post("$BOOKING/bookings/${shared.id}/rooms/${shared.room("r103")}/check-out"), mapOf("confirmEarlyDeparture" to true))
            assertEquals("OPEN", cover(shared, shared.room("r103"))["status"].asText())
        }

        @Test fun `tra chung luu tru clears a room's services on departure and the shared folio with the last room`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SHARED_STAY")
            checkIn(group, "r102")
            order(group.room("r101"), goods())
            val own = cover(group, group.room("r101"), "SERVICE")
            val asked = departure(group, "r101")
            assertEquals("PAYMENT_REQUIRED", asked["state"].asText())
            assertEquals(own["id"].asText(), asked["folioId"].asText())
            call(
                post("$BILLING/folios/${own["id"].asText()}/payments").header("Idempotency-Key", "own"),
                mapOf("amount" to own["balance"].asLong(), "method" to "CARD"),
                201,
            )
            // The shared folio still owes, but another room stays on it: this room can leave.
            assertEquals("CHECKED_OUT", checkOut(group, "r101", first = false))
            val shared = cover(group, group.room("r102"), "STAY")
            assertTrue(shared["balance"].asLong() > 0)
            assertEquals("OPEN", shared["status"].asText())
            assertEquals("PAYMENT_REQUIRED", checkOut(group, "r102"))
            call(
                post("$BILLING/folios/${shared["id"].asText()}/payments").header("Idempotency-Key", "shared"),
                mapOf("amount" to shared["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals("CHECKED_OUT", checkOut(group, "r102", first = false))
            assertEquals("CLOSED", cover(group, group.room("r102"), "STAY")["status"].asText())
        }

        @Test fun `one folio has one invoice and it only holds that folio's lines`() {
            val group = group("r101", "r103")
            checkIn(group, "r101", "SEPARATE")
            val small = cover(group, group.room("r101"))
            val large = cover(group, group.room("r103"))
            val invoice = invoice(small["id"].asText())
            assertEquals(small["total"].asLong(), invoice["total"].asLong())
            assertEquals(large["total"].asLong(), invoice(large["id"].asText())["total"].asLong())
            val (status, _) = response(post(INVOICES), mapOf("folioId" to small["id"].asText(), "buyerName" to "Buyer"))
            assertEquals(409, status)
        }

        @Test fun `a room move keeps the stay on its folio`() {
            val group = group("r101", "r102")
            pay(group, 300_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            val before = money(group)
            val folio = cover(group, group.room("r101"))["id"]
            call(
                post("$BOOKING/bookings/${group.id}/rooms/${group.room("r101")}/move"),
                mapOf("roomId" to "r105", "reason" to "Air conditioner", "rerate" to false),
            )
            assertEquals(folio, cover(group, group.room("r101"))["id"])
            assertEquals(before, money(group))
        }

        @Test fun `a room leaving early keeps a closed folio's voucher line and spreads the rest over the open rooms`() {
            voucher(300_000)
            val group = group("r101", "r103", nights = 2, voucher = "OFF")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r103")
            assertEquals(2_700_000, money(group).total)
            val asked = departure(group, "r101")
            assertEquals("PAYMENT_REQUIRED", asked["state"].asText())
            settle(group, group.room("r101"), "first")
            assertEquals("CHECKED_OUT", checkOut(group, "r101", first = false))
            val closed = cover(group, group.room("r101"))
            assertEquals("CLOSED", closed["status"].asText())
            assertEquals(440_000, closed["total"].asLong())

            assertEquals("PAYMENT_REQUIRED", departure(group, "r103")["state"].asText())
            val after = cover(group, group.room("r101"))
            assertEquals(closed["charges"], after["charges"])
            assertEquals(closed["total"], after["total"])
            val open = cover(group, group.room("r103"))
            assertEquals(-240_000, discount(open))
            assertEquals(760_000, open["total"].asLong())
            assertEquals(1_200_000, money(group).total)
            assertEquals(440_000, money(group).paid)
        }

        @Test fun `a voucher amount no open room can take is lost rather than reaching a closed folio`() {
            voucher(1_400_000)
            val group = group("r101", "r103", nights = 2, voucher = "OFF")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r103")
            departure(group, "r101")
            settle(group, group.room("r101"), "first")
            assertEquals("CHECKED_OUT", checkOut(group, "r101", first = false))
            val closed = cover(group, group.room("r101"))
            assertEquals(220_000, closed["total"].asLong())

            departure(group, "r103")
            assertEquals(closed["charges"], cover(group, group.room("r101"))["charges"])
            val open = cover(group, group.room("r103"))
            assertEquals(-1_000_000, discount(open))
            assertEquals(0, open["total"].asLong())
            assertEquals(220_000, money(group).total)
        }

        @Test fun `extending the rooms still in house leaves a closed folio's voucher line alone`() {
            voucher(300_000)
            val group = group("r101", "r103", voucher = "OFF")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r103")
            departure(group, "r101")
            settle(group, group.room("r101"), "first")
            assertEquals("CHECKED_OUT", checkOut(group, "r101", first = false))
            val closed = cover(group, group.room("r101"))
            assertEquals(400_000, closed["total"].asLong())
            val paid = money(group).paid

            call(
                patch("$BOOKING/bookings/${group.id}"),
                mapOf("version" to version(group), "checkOut" to START.plus(Duration.ofDays(2)).toString()),
            )
            assertEquals(closed["charges"], cover(group, group.room("r101"))["charges"])
            val open = cover(group, group.room("r103"))
            assertEquals(-200_000, discount(open))
            assertEquals(1_800_000, open["total"].asLong())
            assertEquals(2_200_000, money(group).total)
            assertEquals(paid, money(group).paid)
        }

        @Test fun `the no-show job leaves a closed folio's voucher line alone`() {
            voucher(100_003)
            val group = group("r103", "r101", "r104", voucher = "OFF")
            // Rooms booked together fall back on their ids for an order; this one makes the shares round apart.
            listOf("r103" to 0, "r101" to 1, "r104" to 2).forEach { (room, seconds) ->
                jdbc.update("update reservations set created_at=created_at+make_interval(secs => ?) where id=?", seconds, group.room(room))
            }
            repost(group, "r103", "r101", "r104")
            checkIn(group, "r103", "SEPARATE")
            checkIn(group, "r101")
            departure(group, "r103")
            settle(group, group.room("r103"), "first")
            assertEquals("CHECKED_OUT", checkOut(group, "r103", first = false))
            val closed = cover(group, group.room("r103"))
            assertEquals(1_000_000 - 40_001, closed["total"].asLong())
            val paid = money(group).paid

            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(1, markNoShows.execute())
            owner = login()
            assertEquals("NO_SHOW", roomStatus(group, "r104"))
            assertEquals(closed["charges"], cover(group, group.room("r103"))["charges"])
            assertEquals(0, cover(group, group.room("r104"))["total"].asLong())
            assertEquals(500_000 - 20_000, cover(group, group.room("r101"))["total"].asLong())
            assertEquals(1_500_000 - 60_001, money(group).total)
            assertEquals(paid, money(group).paid)
        }

        @Test fun `a payment labelled for a room given up does not close a folio another room is still on`() {
            val group = group("r101", "r103")
            pay(group, 300_000, "deposit")
            checkIn(group, "r101", "SHARED_ALL")
            drop(group, "r103")
            assertEquals("CANCELLED", roomStatus(group, "r103"))
            val folio = cover(group, group.room("r101"))
            val before = money(group)
            val owed = folio["balance"].asLong()
            assertTrue(owed > 0)
            call(
                post(
                    "$BILLING/folios/${folio["id"].asText()}/payments?reservationId=${group.room("r103")}",
                ).header("Idempotency-Key", "gave-up"),
                mapOf("amount" to owed, "method" to "CARD"),
                201,
            )
            val after = cover(group, group.room("r101"))
            assertEquals("OPEN", after["status"].asText())
            assertEquals(0, after["balance"].asLong())
            assertEquals(before.total, money(group).total)
            assertEquals(before.paid + owed, money(group).paid)
            // The room still in house can go on spending on it, and its departure closes the folio.
            order(group.room("r101"), goods())
            settle(group, group.room("r101"), "services")
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            assertEquals("CLOSED", cover(group, group.room("r101"))["status"].asText())
        }

        @Test fun `the folio of a room given up gets its draft when the group's last room leaves`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val group = group("r101", "r103")
            pay(group, 1_620_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            drop(group, "r103")
            val left = cover(group, group.room("r103"))
            assertEquals(1_080_000, left["total"].asLong())
            assertEquals(0, left["balance"].asLong())
            val kept = cover(group, group.room("r101"))
            val before = money(group)

            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            assertEquals("CLOSED", cover(group, group.room("r103"))["status"].asText())
            assertEquals(before, money(group))
            assertEquals(setOf(kept["id"].asText(), left["id"].asText()), queuedInvoices())
            processInvoices.execute()
            assertEquals(mapOf(kept["id"].asText() to kept["total"].asLong(), left["id"].asText() to left["total"].asLong()), drafts())
        }

        @Test fun `a folio left settled but not closed waits for the group before it gets a draft`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val group = group("r101", "r102", "r103")
            pay(group, 2_160_000, "deposit")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r102")
            drop(group, "r103")
            val given = cover(group, group.room("r103"))
            assertEquals(0, given["balance"].asLong())
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            assertEquals("OPEN", cover(group, group.room("r103"))["status"].asText())
            assertEquals(setOf(cover(group, group.room("r101"))["id"].asText()), queuedInvoices())
            assertEquals("CHECKED_OUT", checkOut(group, "r102"))
            assertEquals("CLOSED", cover(group, group.room("r103"))["status"].asText())
            assertTrue(given["id"].asText() in queuedInvoices())
        }

        @Test fun `the room departure route queues the draft of the folio it closed`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val group = group("r101", "r102")
            checkIn(group, "r101", "SEPARATE")
            checkIn(group, "r102")
            val own = settle(group, group.room("r101"), "own")
            call(post("$BOOKING/bookings/${group.id}/rooms/${group.room("r101")}/check-out"), mapOf("confirmEarlyDeparture" to true))
            assertEquals("CLOSED", cover(group, group.room("r101"))["status"].asText())
            assertEquals(setOf(own), queuedInvoices())
        }

        @Test fun `a shared folio left settled by a no-show closes with its draft`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val group = group("r101", "r102")
            pay(group, 1_080_000, "deposit")
            checkIn(group, "r101")
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            val folio = cover(group, group.room("r101"))
            assertEquals("OPEN", folio["status"].asText())
            val paid = money(group).paid

            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(1, markNoShows.execute())
            owner = login()
            val after = cover(group, group.room("r101"))
            assertEquals(0, after["balance"].asLong())
            assertEquals("CLOSED", after["status"].asText())
            assertEquals(paid, money(group).paid)
            assertEquals(1_080_000, money(group).total)
            assertEquals(setOf(folio["id"].asText()), queuedInvoices())
        }

        @Test fun `a shared folio a no-show leaves owing stays open with no draft`() {
            val group = group("r101", "r102")
            checkIn(group, "r101")
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            val before = money(group)
            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(1, markNoShows.execute())
            owner = login()
            val after = cover(group, group.room("r101"))
            assertEquals("OPEN", after["status"].asText())
            assertEquals(500_000, after["balance"].asLong())
            assertEquals(before.paid, money(group).paid)
            assertEquals(emptySet<String>(), queuedInvoices())
        }

        @Test fun `dropping the group's last waiting room closes what came out even with its draft`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val group = group("r101", "r102")
            pay(group, 1_080_000, "deposit")
            checkIn(group, "r101")
            assertEquals("CHECKED_OUT", checkOut(group, "r101"))
            val folio = cover(group, group.room("r101"))
            val paid = money(group).paid
            drop(group, "r102")
            val after = cover(group, group.room("r101"))
            assertEquals(0, after["balance"].asLong())
            assertEquals("CLOSED", after["status"].asText())
            assertEquals(paid, money(group).paid)
            assertEquals(setOf(folio["id"].asText()), queuedInvoices())
        }

        @Test fun `a room-less order reaches the sole kept room's folio`() {
            val group = group("r101", "r103")
            checkIn(group, "r101", "SEPARATE")
            drop(group, "r103")
            val before = money(group)
            val item = goods()
            call(
                post("$INVENTORY/service-orders").header("Idempotency-Key", "no-room"),
                mapOf("type" to "FNB", "bookingId" to group.id, "serveNow" to true, "items" to listOf(mapOf("itemId" to item, "qty" to 1))),
                201,
            )
            val own = cover(group, group.room("r101"))
            assertEquals(1, own["charges"].count { it["type"].asText() == "SERVICE" })
            assertEquals(group.room("r101"), own["charges"].single { it["type"].asText() == "SERVICE" }["originReservationId"].asText())
            assertEquals(before.total + 20_000, money(group).total)
        }

        @Test fun `a room-less checkout fee reaches the sole kept room's folio`() {
            val group = group("r101", "r103")
            checkIn(group, "r101", "SEPARATE")
            drop(group, "r103")
            val before = money(group)
            call(post("$BOOKING/bookings/${group.id}/checkout/initiate"))
            call(
                post("$BOOKING/bookings/${group.id}/checkout/charges"),
                mapOf("lines" to listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 30_000))),
            )
            val own = cover(group, group.room("r101"))
            assertEquals(30_000, own["charges"].single { it["type"].asText() == "EXTRA" }["amount"].asLong())
            assertEquals(before.total + 30_000, money(group).total)
        }

        @Test fun `a group of two live rooms still has to name one on a room-less order`() {
            val group = group("r101", "r103")
            checkIn(group, "r101", "SEPARATE")
            val item = goods()
            val (status, refused) =
                response(
                    post("$INVENTORY/service-orders").header("Idempotency-Key", "no-room"),
                    mapOf(
                        "type" to "FNB",
                        "bookingId" to group.id,
                        "serveNow" to true,
                        "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
                    ),
                )
            assertEquals(409, status)
            assertEquals("BILLING_ORDER_ROOM_REQUIRED", refused["code"].asText())
        }

        @Test fun `a folio refunds a collected source only up to what it received from that source`() {
            val group = group("r101", "r102", source = "AGODA")
            val credited = onAccount(group)
            val source = credited["id"].asText()
            call(
                post("$FINANCE/debts/${credited["debtId"].asText()}/settlements").header("Idempotency-Key", "collect"),
                mapOf("amount" to 1_000_000, "method" to "BANK_TRANSFER"),
                201,
            )
            checkIn(group, "r101", "SEPARATE")
            val first = cover(group, group.room("r101"))["id"].asText()
            val second = cover(group, group.room("r102"))["id"].asText()
            assertEquals(500_000, cover(group, group.room("r101"))["paid"].asLong())
            call(
                post("$BILLING/folios/$first/payments").header("Idempotency-Key", "extra"),
                mapOf("amount" to 300_000, "method" to "CARD"),
                201,
            )
            for ((folio, key) in listOf(first to "less-a", second to "less-b")) {
                call(
                    post("$BILLING/folios/$folio/adjustments").header("Idempotency-Key", key),
                    mapOf("amount" to -500_000, "reason" to "Goodwill"),
                    201,
                )
            }
            refund(first, 400_000, source, "a1")
            assertEquals(100_000, cover(group, group.room("r101"))["settledReceivableRefundSources"].single()["settledRefundable"].asLong())
            val (status, refused) = refundResponse(first, 200_000, source, "a2")
            assertEquals(409, status)
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", refused["code"].asText())
            assertEquals(100_000, refused["params"]["overpayment"].asLong())
            refund(first, 100_000, source, "a3")
            assertEquals(0, cover(group, group.room("r101"))["settledReceivableRefundSources"].size())
            refund(second, 500_000, source, "b1")
            assertEquals(3, count("debt_refunds"))
            assertEquals(300_000, cover(group, group.room("r101"))["paid"].asLong())
            assertEquals(0, cover(group, group.room("r102"))["paid"].asLong())
            assertEquals(1, jdbc.queryForObject("select count(*) from debts where settled=0", Int::class.java))
        }

        @Test fun `a charge naming a room another folio covers is refused as a business error`() {
            val group = group("r101", "r102")
            checkIn(group, "r101", "SEPARATE")
            val before = money(group)
            val first = cover(group, group.room("r101"))["id"].asText()
            val (status, refused) =
                response(
                    post("$BILLING/folios/$first/adjustments").header("Idempotency-Key", "wrong-room"),
                    mapOf("amount" to -10_000, "reason" to "Goodwill", "reservationId" to group.room("r102")),
                )
            assertEquals(409, status)
            assertEquals("BILLING_RESERVATION_FOLIO_CONFLICT", refused["code"].asText())
            assertEquals(before, money(group))
        }

        private data class Group(
            val id: String,
            val rooms: Map<String, String>,
        ) {
            fun room(code: String) = rooms.getValue(code)
        }

        private data class Money(
            val total: Long,
            val paid: Long,
            val cash: Long,
            val receipts: Int,
        )

        private fun voucher(amount: Long) {
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,created_at,updated_at) " +
                    "values ('v-off','hotel-a','OFF','FIXED',?,now(),now())",
                amount,
            )
        }

        /** Pays what a room's stay folio owes and returns that folio. */
        private fun settle(
            group: Group,
            room: String,
            key: String,
        ): String {
            val folio = folios(group)["folios"].map { it["folio"] }.single { it["id"] == cover(group, room)["id"] }
            call(
                post("$BILLING/folios/${folio["id"].asText()}/payments").header("Idempotency-Key", key),
                mapOf("amount" to folio["balance"].asLong(), "method" to "CARD"),
                201,
            )
            return folio["id"].asText()
        }

        private fun discount(folio: JsonNode) =
            folio["charges"].filter { it["type"].asText() == "DISCOUNT" }.sumOf { it["amount"].asLong() }

        /** Takes [room], still waiting, off a group in house. */
        private fun drop(
            group: Group,
            room: String,
        ) = call(
            patch("$BOOKING/bookings/${group.id}"),
            mapOf(
                "version" to version(group),
                "rooms" to
                    group.rooms
                        .filterKeys { it != room }
                        .values
                        .map { mapOf("bookingRoomId" to it) },
            ),
        )

        /** Posts the room lines again, so a room order pinned after booking reaches them. */
        private fun repost(
            group: Group,
            vararg rooms: String,
        ) = call(
            patch("$BOOKING/bookings/${group.id}"),
            mapOf(
                "version" to version(group),
                "rooms" to rooms.map { mapOf("bookingRoomId" to group.room(it), "roomTypeId" to roomType(it), "roomId" to it) },
            ),
        )

        private fun roomStatus(
            group: Group,
            room: String,
        ) = jdbc.queryForObject("select status from reservations where id=?", String::class.java, group.room(room))

        private fun queuedInvoices() = jdbc.queryForList("select folio_id from reservation_invoice_jobs", String::class.java).toSet()

        private fun drafts() =
            jdbc.queryForList("select folio_id, total from einvoices").associate {
                it["folio_id"] as String to
                    (it["total"] as Number).toLong()
            }

        private fun refund(
            folio: String,
            amount: Long,
            source: String,
            key: String,
        ) = assertEquals(201, refundResponse(folio, amount, source, key).first)

        private fun refundResponse(
            folio: String,
            amount: Long,
            source: String,
            key: String,
        ) = response(
            post("$BILLING/folios/$folio/refunds").header("Idempotency-Key", key),
            mapOf("amount" to amount, "method" to "BANK_TRANSFER", "reason" to "Return excess", "sourcePaymentId" to source),
        )

        private fun onAccount(group: Group) =
            call(
                post("$BILLING/bookings/${group.id}/payments").header("Idempotency-Key", "ota"),
                mapOf("amount" to folios(group)["folios"][0]["folio"]["total"].asLong(), "method" to "OTA_COLLECT"),
                201,
            )["payment"]

        private fun group(
            vararg rooms: String,
            source: String? = null,
            nights: Long = 1,
            voucher: String? = null,
        ): Group {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    mapOf(
                        "bookerGuestId" to "guest",
                        "checkIn" to START.toString(),
                        "checkOut" to START.plus(Duration.ofDays(nights)).toString(),
                        "status" to "CONFIRMED",
                        "rooms" to rooms.map { mapOf("roomTypeId" to roomType(it), "roomId" to it) },
                    ) + source?.let { mapOf("source" to it) }.orEmpty() + voucher?.let { mapOf("voucherCode" to it) }.orEmpty(),
                    201,
                )
            return Group(booked["id"].asText(), booked["rooms"].associate { it["roomId"].asText() to it["id"].asText() })
        }

        private fun roomType(room: String) = if (room in setOf("r103", "r104")) "big" else "std"

        private fun pay(
            group: Group,
            amount: Long,
            key: String,
        ) = call(
            post("$BILLING/bookings/${group.id}/payments").header("Idempotency-Key", key),
            mapOf("amount" to amount, "method" to "CARD"),
            201,
        )["payment"]["id"].asText()

        private fun checkIn(
            group: Group,
            room: String,
            mode: String? = null,
        ) = call(
            post("$BOOKING/bookings/${group.id}/rooms/${group.room(room)}/check-in"),
            mapOf("people" to people(room)) + listOfNotNull(mode?.let { "paymentMode" to it }).toMap(),
        )

        private fun reverse(
            group: Group,
            room: String,
        ) = call(post("$BOOKING/bookings/${group.id}/rooms/${group.room(room)}/check-in/reverse"), mapOf("roomStatus" to "READY"))

        /** Reviews on the first pass; on the next ones the desk only gives the key back. */
        private fun checkOut(
            group: Group,
            room: String,
            first: Boolean = true,
        ) = departure(group, room, first)["state"].asText()

        private fun departure(
            group: Group,
            room: String,
            first: Boolean = true,
        ) = call(
            post("$BOOKING/reservations/${group.room(room)}/checkout"),
            mapOf("keyReturned" to true) +
                if (first) {
                    mapOf(
                        "extras" to emptyList<Any>(),
                        "reviewNote" to "Checked",
                        "expectedReviewVersion" to 0,
                        "confirmEarlyDeparture" to true,
                    )
                } else {
                    emptyMap()
                },
        )

        private fun people(room: String) =
            listOf(
                mapOf(
                    "fullName" to "Nguyen Van Khach",
                    "dateOfBirth" to "1990-01-02",
                    "nationality" to "VN",
                    "documentNumber" to "012345678${room.removePrefix("r")}",
                    "gender" to "female",
                    "ageGroup" to "ADULT",
                    "address" to "12 Tran Phu, Da Nang",
                ),
            )

        /** No route adds a room once a group is in house, so the folio side is entered where the room's stay would open it. */
        private fun joinRoom(
            group: Group,
            room: String,
        ): String {
            val id = "joined-$room"
            jdbc.update(
                """
                insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,code,expires_at,status)
                select stay_kind,?,accommodation_id,booking_id,?,?,expires_at,'PENDING' from reservations where id=?
                """.trimIndent(),
                id,
                room,
                "JOIN${room.uppercase()}",
                group.room("r102"),
            )
            openFolio.execute(OpenReservationFolioCommand("hotel-a", id))
            return id
        }

        private fun folios(group: Group) = call(get("$BILLING/bookings/${group.id}/folios"))

        /** The folio covering [room] for [kind] of money. */
        private fun cover(
            group: Group,
            room: String,
            kind: String = "STAY",
        ): JsonNode =
            folios(group)["folios"]
                .single { account ->
                    account["rooms"].any {
                        it["reservationId"].asText() == room &&
                            it["kinds"].any { k -> k.asText() == kind }
                    }
                }["folio"]

        private fun money(group: Group): Money {
            val all = folios(group)["folios"].map { it["folio"] }
            return Money(
                all.sumOf { it["total"].asLong() },
                all.sumOf { it["paid"].asLong() },
                jdbc.queryForObject(
                    "select coalesce(sum(case when direction='IN' then amount else -amount end),0) from cash_entries",
                    Long::class.java,
                )!!,
                count("payments"),
            )
        }

        private fun lockedAt(group: Group) =
            jdbc.queryForObject("select folio_locked_at from bookings where id=?", java.sql.Timestamp::class.java, group.id)

        private fun version(group: Group) = call(get("$BOOKING/bookings/${group.id}"))["version"].asLong()

        private fun goods(): String {
            val item =
                call(
                    post("$INVENTORY/items"),
                    mapOf("name" to "Cola", "type" to "GOODS", "group" to "FNB", "unit" to "lon", "price" to 20_000, "lowThreshold" to 0),
                    201,
                )["id"].asText()
            val receipt =
                call(
                    post("$INVENTORY/documents"),
                    mapOf("type" to "IN", "lines" to listOf(mapOf("itemId" to item, "qty" to 10, "unitCost" to 0))),
                    201,
                )
            call(post("$INVENTORY/documents/${receipt["id"].asText()}/post"))
            return item
        }

        private fun order(
            reservation: String,
            item: String,
        ) = call(
            post("$INVENTORY/service-orders").header("Idempotency-Key", "order-$reservation"),
            mapOf(
                "type" to "FNB",
                "reservationId" to reservation,
                "serveNow" to true,
                "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
            ),
            201,
        )

        private fun invoice(folio: String) = call(post(INVOICES), mapOf("folioId" to folio, "buyerName" to "Buyer"), 201)

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun policy(
            key: String,
            value: String,
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,'hotel-a',?,cast(? as jsonb),now(),now())",
                "hotel-a-$key",
                key,
                value,
            )
        }

        private fun response(
            request: AbstractMockHttpServletRequestBuilder<*>,
            body: Any? = null,
            token: String? = owner,
        ): Pair<Int, JsonNode> {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val result = mvc.perform(request.with(bookingCreationKey)).andReturn().response
            return result.status to if (result.contentAsString.isBlank()) json.createObjectNode() else json.readTree(result.contentAsString)
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            body: Any? = null,
            expected: Int = 200,
            token: String? = owner,
        ): JsonNode {
            val (status, result) = response(request, body, token)
            assertEquals(expected, status, "Unexpected HTTP status: $result")
            return result
        }

        private fun login(): String {
            val email = "owner-a@example.test"
            val challenge =
                call(
                    post("/api/authentication/otp/request"),
                    mapOf("type" to "OWNER", "email" to email, "password" to "correct-password-123"),
                    token = null,
                )["challengeId"].asText()
            val token =
                call(
                    post("/api/authentication/otp/verify"),
                    mapOf("challengeId" to challenge, "code" to mail.code(email)),
                    token = null,
                )["accessToken"].asText()
            startFixtureDuty(mvc, json, token)
            return token
        }
    }
