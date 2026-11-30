package com.diid.stayflow.booking

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioCommand
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.finance.application.command.CreditReceivableCommand
import com.diid.stayflow.finance.application.port.inbound.CreditReceivableUseCase
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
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
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.nio.file.Files
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

/** Q176/Q180: what a booking closed by cancel, no-show or hold expiry leaves behind, money and retention, on the real ledger. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(ClosedBookingReceivablePostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class ClosedBookingReceivablePostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: CapturedVerificationEmail,
        private val clock: TestClock,
        private val markNoShows: MarkNoShowBookingsUseCase,
        private val expireHolds: ExpireHoldBookingsUseCase,
        private val postCharge: PostChargeUseCase,
        private val credit: CreditReceivableUseCase,
        private val purge: PurgeGuestIdentitiesUseCase,
        private val reinstateFolio: ReinstateFolioUseCase,
    ) {
        companion object {
            private val START = Instant.parse("2026-09-25T03:00:00Z")

            /** The first hour the job marks a booking of [START] a no-show: past the business day close of 06:00 local. */
            private val NO_SHOW = START.plus(Duration.ofHours(20))
            private val ZONE = ZoneId.of("Asia/Ho_Chi_Minh")

            /** NO_SHOW falls in business date 26/09, which closes at 06:00 local the next morning. */
            private val WINDOW_ENDS =
                LocalDate
                    .of(2026, 9, 27)
                    .atTime(LocalTime.of(6, 0))
                    .atZone(ZONE)
                    .toInstant()
            private const val BOOKING = "/api/booking/accommodations/hotel-a"
            private const val BILLING = "/api/billing/accommodations/hotel-a"
            private const val FINANCE = "/api/finance/accommodations/hotel-a"
            private const val PHONE = "0909999999"
            private const val EMAIL = "booker@example.test"
            private val media = Files.createTempDirectory("closed-booking-media-")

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
            fun closedBookingClock() = TestClock()
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        /** A refund on account a reinstate wrote: the debt it came from and who it was recorded by. */
        private data class Returned(
            val amount: Long,
            val debtId: String,
            val actorType: String,
            val actorId: String,
        )

        private data class Stay(
            val id: String,
            val rooms: Map<String, String>,
        ) {
            fun room(id: String) = rooms.getValue(id)
        }

        private lateinit var owner: String

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('owner-a','owner-a@example.test',?,'Owner',true,now(),now())",
                LoginIdentityFixture.forEmail(jdbc, "owner-a@example.test", passwords.passwordHash("correct-password-123")),
            )
            jdbc.execute(
                """
                insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at)
                    values ('hotel-a','owner-a','Hotel','CLOSE','test','active','StayFlow',now(),now());
                insert into floors(id,accommodation_id,code,name,created_at,updated_at)
                    values ('floor','hotel-a','F1','Floor 1',now(),now());
                insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at)
                    values ('ready','hotel-a','READY','READY',now(),now()),('occupied','hotel-a','OCCUPIED','OCCUPIED',now(),now()),
                        ('dirty','hotel-a','DIRTY','DIRTY',now(),now()),('maintenance','hotel-a','MAINTENANCE','MAINTENANCE',now(),now());
                insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,
                    created_at,updated_at) values ('std','hotel-a','STD','Standard',1,0,2,1,now(),now());
                insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour,
                    price_overnight,created_at,updated_at)
                    values ('rate-std','hotel-a','std',500000,100000,50000,300000,now(),now());
                insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at)
                    values ('r101','hotel-a','101','std','floor','ready',now(),now()),
                        ('r102','hotel-a','102','std','floor','ready',now(),now());
                """.trimIndent(),
            )
            GuestFixtures.insert(jdbc, "guest", "hotel-a", "G-A", "Nguyen Van A", phone = PHONE, email = EMAIL)
            policy("stay.check_in_out", """{"checkIn":"10:00","checkOut":"10:00"}""")
            policy("finance.cash_shift_mode", """{"mode":"DAILY","businessDayClosesAt":"06:00"}""")
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test")
        }

        @Test fun `a desk cancel moves unpaid services to a debt in the booker's name and queues the guest`() {
            val stay = stay("r101")
            service(stay, "r101", 200_000)

            assertEquals("CANCELLED", cancel(stay)["status"].asText())

            val debt = debt()
            assertEquals("Nguyen Van A", debt["partyName"].asText())
            assertEquals(200_000, debt["total"].asLong())
            assertEquals("OPEN", debt["status"].asText())
            assertEquals(PHONE, debt["contactPhone"].asText())
            assertEquals(EMAIL, debt["contactEmail"].asText())
            assertTrue(debt["contactName"].isNull)
            assertEquals(stay.id, debt["bookingId"].asText())
            assertEquals("CLOSED", folio(stay)["status"].asText())
            assertEquals(0, folio(stay)["balance"].asLong())
            assertEquals(listOf("OWNER", "owner-a"), payer())
            assertEquals(1, count("debts where created_by_actor_type = 'OWNER' and created_by_actor_id = 'owner-a'"))
            assertEquals(0, count("cash_entries"))
            assertEquals(1, count("hotel_audit_events where action_code = 'billing.folio.transferred'"))
            assertEquals(START.plus(Duration.ofHours(24)), purgeAfter())
        }

        @Test fun `only what is unpaid moves when part of the services was paid`() {
            val stay = stay("r101")
            service(stay, "r101", 200_000)
            pay(stay, 50_000)

            cancel(stay)

            assertEquals(150_000, debt()["total"].asLong())
            assertEquals(200_000, folio(stay)["paid"].asLong())
            assertEquals("CLOSED", folio(stay)["status"].asText())
        }

        @Test fun `a balance of zero opens no debt and the guest is still queued`() {
            val settled = stay("r101")
            pay(settled, 100_000)
            cancel(settled)
            assertEquals(100_000, folio(settled)["total"].asLong())
            assertEquals("CLOSED", folio(settled)["status"].asText())

            val unpaid = stay("r102")
            cancel(unpaid)
            assertEquals(0, folio(unpaid)["total"].asLong())
            assertEquals("CLOSED", folio(unpaid)["status"].asText())

            assertEquals(0, count("debts"))
            assertEquals(1, count("payments"))
            assertEquals(START.plus(Duration.ofHours(24)), purgeAfter())
        }

        @Test fun `a guest with money overpaid leaves a folio open and owes nobody`() {
            val stay = stay("r101", status = "HOLD")
            pay(stay, 300_000)
            hold(stay)

            clock.now = START.plus(Duration.ofHours(1))
            assertEquals(1, expireHolds.execute())

            assertEquals(0, count("debts"))
            assertEquals(-300_000, refreshed { folio(stay) }["balance"].asLong())
            assertEquals("OPEN", folio(stay)["status"].asText())
            assertEquals(clock.now.plus(Duration.ofHours(24)), purgeAfter())
        }

        @Test fun `the no-show job records the system and holds the guest for the whole reinstate window`() {
            policy("guest.identity_retention", """{"purgeAfterCheckoutHours":1,"unusedDeclarationDays":7}""")
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)

            clock.now = NO_SHOW
            assertEquals(1, markNoShows.execute())

            assertEquals(listOf("SYSTEM", "booking-closure"), payer())
            assertEquals(1, count("debts where created_by_actor_type = 'SYSTEM' and created_by_actor_id = 'booking-closure'"))
            assertEquals(PHONE, refreshed { debt() }["contactPhone"].asText())
            assertEquals(WINDOW_ENDS, purgeAfter())
            assertEquals(1, count("guest_common where purge_after is not null"))

            // A row queued sooner by an earlier stay is not purged inside the window: the job moves it to the end of it.
            queue(NO_SHOW)
            clock.now = WINDOW_ENDS.minusSeconds(1)
            purge.execute()
            assertEquals(0, count("guest_common where purged_at is not null"))
            assertEquals(WINDOW_ENDS, purgeAfter())

            clock.now = WINDOW_ENDS
            assertTrue(purge.execute() > 0)
            assertEquals(1, count("guest_common where id = 'guest' and purged_at is not null"))
        }

        @Test fun `a later closure of the same guest cannot bring the purge inside a no-show's window`() {
            policy("guest.identity_retention", """{"purgeAfterCheckoutHours":1,"unusedDeclarationDays":7}""")
            val missed = stay("r101", nights = 2)
            val later = stay("r102", from = NO_SHOW.plus(Duration.ofHours(2)))
            clock.now = NO_SHOW
            assertEquals(1, markNoShows.execute())

            clock.now = NO_SHOW.plus(Duration.ofHours(1))
            refreshed { cancel(later) }
            assertEquals(WINDOW_ENDS, purgeAfter())
            assertEquals("NO_SHOW", status(missed))
        }

        @Test fun `reinstating inside the window keeps the guest and returns a debt nobody paid to the folio`() {
            policy("guest.identity_retention", """{"purgeAfterCheckoutHours":1,"unusedDeclarationDays":7}""")
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            clock.now = NO_SHOW.plus(Duration.ofHours(1))
            val debt = refreshed { debt() }["id"].asText()

            assertEquals("CONFIRMED", reinstate(stay)["status"].asText())

            // Nobody paid: the debt is gone, its contact with it, and the folio owes the 200k with the stay.
            val voided = debt(debt)
            assertEquals("VOID", voided["status"].asText())
            assertEquals(0, voided["remaining"].asLong())
            assertEquals("Nguyen Van A", voided["partyName"].asText())
            assertTrue(voided["contactPhone"].isNull)
            assertTrue(voided["contactEmail"].isNull)
            val folio = folio(stay)
            assertEquals("OPEN", folio["status"].asText())
            assertEquals(0, folio["paid"].asLong())
            assertEquals(folio["total"].asLong(), folio["balance"].asLong())
            assertTrue(folio["total"].asLong() > 200_000)
            assertEquals(listOf(Returned(200_000, debt, "OWNER", "owner-a")), returned())
            assertEquals(1, folio["payments"].count { it["kind"].asText() == "REFUND" && it["debtId"].asText() == debt })
            assertEquals(0, count("cash_entries"))
            assertEquals(1, count("hotel_audit_events where action_code = 'billing.payment.refunded'"))

            // A retry finds a confirmed booking and nothing left to return.
            assertEquals(409, response(post("$BOOKING/bookings/${stay.id}/reinstate")).first)
            assertEquals(1, returned().size)

            queue(clock.now)
            clock.now = WINDOW_ENDS.plusSeconds(1)
            purge.execute()
            assertEquals(0, count("guest_common where purged_at is not null"))
            assertTrue(purgeAfter()!!.isAfter(clock.now))
        }

        @Test fun `reinstating keeps what the desk took and returns only the moved balance`() {
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            pay(stay, 50_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            assertEquals(150_000, refreshed { debt() }["total"].asLong())

            reinstate(stay)

            val folio = folio(stay)
            assertEquals(50_000, folio["paid"].asLong())
            assertEquals(folio["total"].asLong() - 50_000, folio["balance"].asLong())
            assertEquals("VOID", debt()["status"].asText())
        }

        @Test fun `a debt part paid before the reinstate finishes at what was paid and the rest returns to the folio`() {
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            val debt = refreshed { debt() }["id"].asText()
            settle(debt, 50_000, "part")
            assertEquals(1, count("cash_entries"))

            reinstate(stay)

            val finished = debt(debt)
            assertEquals("SETTLED", finished["status"].asText())
            assertEquals(50_000, finished["total"].asLong())
            assertEquals(50_000, finished["settled"].asLong())
            assertEquals(0, finished["remaining"].asLong())
            assertEquals("Nguyen Van A", finished["partyName"].asText())
            assertTrue(finished["contactPhone"].isNull)
            assertTrue(finished["contactEmail"].isNull)
            val folio = folio(stay)
            assertEquals(50_000, folio["paid"].asLong())
            assertEquals(folio["total"].asLong() - 50_000, folio["balance"].asLong())
            assertEquals(listOf(Returned(150_000, debt, "OWNER", "owner-a")), returned())
            assertEquals(1, count("cash_entries"))
        }

        @Test fun `a debt paid in full stays as it is and the folio keeps the money`() {
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            val debt = refreshed { debt() }["id"].asText()
            settle(debt, 200_000, "all")

            reinstate(stay)

            val settled = debt(debt)
            assertEquals("SETTLED", settled["status"].asText())
            assertEquals(200_000, settled["total"].asLong())
            assertEquals(200_000, settled["settled"].asLong())
            assertEquals(200_000, folio(stay)["paid"].asLong())
            assertEquals(emptyList<Returned>(), returned())
            assertEquals(1, count("cash_entries"))
        }

        @Test fun `a debt the desk transferred by hand stays open through a reinstate`() {
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            jdbc.update("delete from guest_sensitive where common_id = 'guest'")
            jdbc.update("update guest_common set purged_at = now() where id = 'guest'")
            clock.now = NO_SHOW
            markNoShows.execute()
            assertEquals(0, refreshed { count("debts") })
            call(
                post("$BILLING/bookings/${stay.id}/receivable-transfers").header("Idempotency-Key", "desk"),
                mapOf("amount" to 200_000, "partyName" to "Acme Travel", "contactPhone" to "0280000000"),
                201,
            )

            reinstate(stay)

            val debt = debt()
            assertEquals("OPEN", debt["status"].asText())
            assertEquals(200_000, debt["total"].asLong())
            assertEquals("0280000000", debt["contactPhone"].asText())
            assertEquals(200_000, folio(stay)["paid"].asLong())
            assertEquals(emptyList<Returned>(), returned())
        }

        @Test fun `each closure of a booking closed and reinstated twice returns its own debt`() {
            val stay = stay("r101", nights = 3)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            val first = refreshed { debt() }["id"].asText()
            settle(first, 50_000, "part")
            reinstate(stay)

            clock.now = NO_SHOW.plus(Duration.ofHours(24))
            assertEquals(1, markNoShows.execute())
            val second = refreshed { debts() }.single { it["id"].asText() != first }
            assertEquals(150_000, second["total"].asLong())
            assertEquals("OPEN", second["status"].asText())
            assertEquals("CLOSED", folio(stay)["status"].asText())

            reinstate(stay)

            assertEquals("SETTLED", debt(first)["status"].asText())
            assertEquals(50_000, debt(first)["total"].asLong())
            assertEquals("VOID", debt(second["id"].asText())["status"].asText())
            val folio = folio(stay)
            assertEquals("OPEN", folio["status"].asText())
            assertEquals(50_000, folio["paid"].asLong())
            assertEquals(folio["total"].asLong() - 50_000, folio["balance"].asLong())
            assertEquals(
                setOf(Returned(150_000, first, "OWNER", "owner-a"), Returned(150_000, second["id"].asText(), "OWNER", "owner-a")),
                returned().toSet(),
            )
            assertEquals(2, returned().size)
            assertEquals(1, count("cash_entries"))
        }

        @Test fun `reinstating needs no folio permission for the debt to return`() {
            staff("clerk", listOf("booking.booking.read", "booking.booking.update"))
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            val debt = refreshed { debt() }["id"].asText()
            val clerk = login("STAFF", "clerk@example.test", "hotel-a")

            call(post("$BOOKING/bookings/${stay.id}/reinstate"), token = clerk)

            assertEquals("VOID", debt(debt)["status"].asText())
            assertEquals(listOf(Returned(200_000, debt, "STAFF", "clerk")), returned())
        }

        @Test fun `a reinstate with no person behind it records the system`() {
            val stay = stay("r101", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            val debt = refreshed { debt() }["id"].asText()

            reinstateFolio.execute(ReinstateFolioCommand("hotel-a", stay.id, NO_SHOW, null, stay.rooms.values.toSet()))

            assertEquals(listOf(Returned(200_000, debt, "SYSTEM", "booking-closure")), returned())
        }

        @Test fun `a group split after the return shares only what stayed paid`() {
            val stay = stay("r101", "r102", nights = 2)
            service(stay, "r101", 200_000)
            clock.now = NO_SHOW
            markNoShows.execute()
            settle(refreshed { debt() }["id"].asText(), 50_000, "part")
            reinstate(stay)
            assertEquals(50_000, folio(stay)["paid"].asLong())

            clock.now = NO_SHOW.plus(Duration.ofHours(4))
            refreshed { checkIn(stay, "r101", "SEPARATE") }

            val split = call(get("$BILLING/bookings/${stay.id}/folios"))["folios"].map { it["folio"] }
            assertEquals(2, split.size)
            assertEquals(50_000, split.sumOf { it["paid"].asLong() })
            assertTrue(jdbc.queryForObject("select sum(amount) from folio_transfers", Long::class.java)!! in 1..50_000)
        }

        @Test fun `an expired hold takes the same path as a cancel`() {
            val stay = stay("r101", status = "HOLD")
            service(stay, "r101", 200_000)
            hold(stay)

            clock.now = START.plus(Duration.ofHours(1))
            assertEquals(1, expireHolds.execute())

            assertEquals(listOf("SYSTEM", "booking-closure"), payer())
            assertEquals(200_000, refreshed { debt() }["total"].asLong())
            assertEquals(EMAIL, refreshed { debt() }["contactEmail"].asText())
            assertEquals("CLOSED", folio(stay)["status"].asText())
            assertEquals(clock.now.plus(Duration.ofHours(24)), purgeAfter())
        }

        @Test fun `the desk needs no transfer permission for a closure to open the debt`() {
            staff("clerk", listOf("booking.booking.read", "booking.booking.cancel"))
            val clerk = login("STAFF", "clerk@example.test", "hotel-a")
            val stay = stay("r101")
            service(stay, "r101", 200_000)

            call(post("$BOOKING/bookings/${stay.id}/cancel"), mapOf("reason" to "Guest called"), token = clerk)

            assertEquals(listOf("STAFF", "clerk"), payer())
            assertEquals(1, count("debts where total = 200000"))
        }

        @Test fun `a booker with no phone or email still owes by name and the debt holds no contact`() {
            GuestFixtures.insert(jdbc, "ota", "hotel-a", "G-OTA", "Ota Guest")
            val stay = stay("r101", booker = "ota")
            service(stay, "r101", 200_000)

            cancel(stay)

            val debt = debt()
            assertEquals("Ota Guest", debt["partyName"].asText())
            assertTrue(debt["contactPhone"].isNull)
            assertTrue(debt["contactEmail"].isNull)
            assertEquals(1, count("debts where personal_contact"))
        }

        @Test fun `a malformed email is left off the debt and never fails the cancel`() {
            GuestFixtures.insert(jdbc, "typo", "hotel-a", "G-TYPO", "Typo Guest", phone = "0911111111", email = "not an email")
            val stay = stay("r101", booker = "typo")
            service(stay, "r101", 200_000)

            assertEquals("CANCELLED", cancel(stay)["status"].asText())

            val debt = debt()
            assertEquals("0911111111", debt["contactPhone"].asText())
            assertTrue(debt["contactEmail"].isNull)
        }

        @Test fun `a booker with no name left opens no debt and the amount stays on the open folio`() {
            val stay = stay("r101")
            service(stay, "r101", 200_000)
            jdbc.update("delete from guest_sensitive where common_id = 'guest'")
            jdbc.update("update guest_common set purged_at = now() where id = 'guest'")

            assertEquals("CANCELLED", cancel(stay)["status"].asText())

            assertEquals(0, count("debts"))
            assertEquals("OPEN", folio(stay)["status"].asText())
            assertEquals(200_000, folio(stay)["balance"].asLong())
        }

        @Test fun `a room given up inside an open booking opens no debt and queues nobody`() {
            val stay = stay("r101", "r102")
            service(stay, "r102", 200_000)
            val booking = call(get("$BOOKING/bookings/${stay.id}"))
            val keep = listOf(mapOf("bookingRoomId" to stay.room("r101")))

            val shrunk = call(patch("$BOOKING/bookings/${stay.id}"), mapOf("version" to booking["version"].asLong(), "rooms" to keep))

            assertEquals("CONFIRMED", shrunk["status"].asText())
            assertEquals(0, count("debts"))
            assertEquals(0, count("guest_common where purge_after is not null"))
        }

        @Test fun `an external PMS hotel never opens a debt`() {
            val desk = stay("r101")
            val job = stay("r102", status = "HOLD")
            listOf(desk to "r101", job to "r102").forEach { (stay, room) -> service(stay, room, 200_000) }
            hold(job)
            jdbc.update("update accommodations set pms_profile_id = 'EXTERNAL' where id = 'hotel-a'")

            assertEquals(409, response(post("$BOOKING/bookings/${desk.id}/cancel"), mapOf("reason" to "Guest called")).first)
            clock.now = NO_SHOW
            assertEquals(0, markNoShows.execute())
            assertEquals(0, expireHolds.execute())

            assertEquals(0, count("debts"))
            assertEquals(0, count("payments"))
            assertEquals(0, count("guest_common where purge_after is not null"))
        }

        @Test fun `a group split at check-in and reversed closes on one folio with one debt`() {
            val stay = stay("r101", "r102")
            checkIn(stay, "r101", "SEPARATE")
            assertTrue(count("folios") > 1)
            call(post("$BOOKING/bookings/${stay.id}/rooms/${stay.room("r101")}/check-in/reverse"), mapOf("roomStatus" to "READY"))
            service(stay, "r101", 200_000)
            service(stay, "r102", 100_000)

            cancel(stay)

            assertEquals(1, count("debts"))
            assertEquals(300_000, debt()["total"].asLong())
        }

        @Test fun `settling a closed booking's debt clears the guest's contact and keeps the name for the ledger`() {
            val stay = stay("r101")
            service(stay, "r101", 200_000)
            cancel(stay)
            val id = debt()["id"].asText()
            assertEquals(PHONE, party("Nguyen")["contactPhone"].asText())

            settle(id, 50_000, "first")
            assertEquals(PHONE, debt(id)["contactPhone"].asText())

            settle(id, 150_000, "last")
            val settled = debt(id)
            assertEquals("SETTLED", settled["status"].asText())
            assertEquals("Nguyen Van A", settled["partyName"].asText())
            assertTrue(settled["contactPhone"].isNull)
            assertTrue(settled["contactEmail"].isNull)
            assertEquals(0, count("debts where contact_name is not null or contact_phone is not null or contact_email is not null"))
            val offered = party("Nguyen")
            assertEquals("Nguyen Van A", offered["name"].asText())
            assertTrue(offered["contactPhone"].isNull)
            assertTrue(offered["contactEmail"].isNull)
        }

        @Test fun `voiding a closed booking's debt clears the guest's contact`() {
            val stay = stay("r101")
            service(stay, "r101", 200_000)
            cancel(stay)
            val paymentId = jdbc.queryForObject("select id from payments", String::class.java)!!

            credit.execute(CreditReceivableCommand("hotel-a", "FOLIO_PAYMENT", paymentId, 200_000))

            val voided = debt()
            assertEquals("VOID", voided["status"].asText())
            assertEquals("Nguyen Van A", voided["partyName"].asText())
            assertTrue(voided["contactPhone"].isNull)
            assertTrue(voided["contactEmail"].isNull)
        }

        @Test fun `a debt the desk transferred keeps its contact after settling and stays on offer`() {
            val stay = stay("r101")
            checkIn(stay, "r101")
            val owed = folio(stay)["balance"].asLong()
            call(
                post("$BILLING/bookings/${stay.id}/receivable-transfers").header("Idempotency-Key", "desk"),
                mapOf("amount" to owed, "partyName" to "Acme Travel", "contactName" to "Ms Lan", "contactPhone" to "0280000000"),
                201,
            )
            val id = debt()["id"].asText()

            settle(id, owed, "all")

            assertEquals("SETTLED", debt(id)["status"].asText())
            assertEquals("0280000000", debt(id)["contactPhone"].asText())
            assertEquals("Ms Lan", party("Acme")["contactName"].asText())
        }

        private fun stay(
            vararg rooms: String,
            status: String = "CONFIRMED",
            booker: String = "guest",
            nights: Long = 1,
            from: Instant = START,
        ): Stay {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    mapOf(
                        "bookerGuestId" to booker,
                        "checkIn" to from.toString(),
                        "checkOut" to from.plus(Duration.ofDays(nights)).toString(),
                        "status" to status,
                        "rooms" to rooms.map { mapOf("roomTypeId" to "std", "roomId" to it) },
                    ),
                    201,
                )
            return Stay(booked["id"].asText(), booked["rooms"].associate { it["roomId"].asText() to it["id"].asText() })
        }

        /** A line nobody paid for that outlives the stay's room charges, as a served order does. */
        private fun service(
            stay: Stay,
            room: String,
            amount: Long,
        ) {
            postCharge.execute(
                PostChargeCommand(
                    "hotel-a",
                    stay.id,
                    "SERVICE",
                    "SERVICE_ORDER",
                    UUID.randomUUID().toString(),
                    "Airport pickup",
                    1,
                    amount,
                    hasVat = false,
                    reservationId = stay.room(room),
                ),
            )
        }

        private fun pay(
            stay: Stay,
            amount: Long,
        ) = call(
            post("$BILLING/bookings/${stay.id}/payments").header("Idempotency-Key", "pay-${stay.id}"),
            mapOf("amount" to amount, "method" to "CARD"),
            201,
        )

        private fun checkIn(
            stay: Stay,
            room: String,
            mode: String? = null,
        ) = call(
            post("$BOOKING/bookings/${stay.id}/rooms/${stay.room(room)}/check-in"),
            mapOf("people" to people(room)) + listOfNotNull(mode?.let { "paymentMode" to it }).toMap(),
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

        private fun cancel(stay: Stay) = call(post("$BOOKING/bookings/${stay.id}/cancel"), mapOf("reason" to "Guest called"))

        private fun reinstate(stay: Stay) = call(post("$BOOKING/bookings/${stay.id}/reinstate"))

        private fun hold(stay: Stay) {
            jdbc.update(
                "update bookings set status = 'HOLD', hold_expires_at = ? where id = ?",
                Timestamp.from(START.plus(Duration.ofMinutes(30))),
                stay.id,
            )
        }

        private fun settle(
            debt: String,
            amount: Long,
            key: String,
        ) = call(
            post("$FINANCE/debts/$debt/settlements").header("Idempotency-Key", key),
            mapOf("amount" to amount, "method" to "BANK_TRANSFER"),
            201,
        )

        private fun debts(): JsonNode = call(get("$FINANCE/debts").param("kind", "AR"))["items"]

        private fun debt(): JsonNode = debts().single()

        private fun debt(id: String): JsonNode = debts().single { it["id"].asText() == id }

        private fun party(search: String): JsonNode = call(get("$BILLING/receivable-parties").param("q", search))["parties"].single()

        private fun folio(stay: Stay): JsonNode = call(get("$BILLING/bookings/${stay.id}/folio"))

        private fun status(stay: Stay) = jdbc.queryForObject("select status from bookings where id = ?", String::class.java, stay.id)

        /** A time jump ends the sign-in, as a shift would. */
        private fun <T> refreshed(read: () -> T): T {
            owner = login("OWNER", "owner-a@example.test")
            return read()
        }

        private fun payer() =
            jdbc
                .queryForMap("select received_by_actor_type, received_by_actor_id from payments where method = 'DIRECT_BILL'")
                .values
                .toList()

        private fun returned() =
            jdbc.query(
                "select amount, debt_id, received_by_actor_type, received_by_actor_id from payments " +
                    "where kind = 'REFUND' and method = 'DIRECT_BILL' and cash_entry_id is null order by paid_at",
            ) { row, _ -> Returned(row.getLong(1), row.getString(2), row.getString(3), row.getString(4)) }

        private fun purgeAfter(id: String = "guest") =
            jdbc.queryForObject("select purge_after from guest_common where id = ?", Timestamp::class.java, id)?.toInstant()

        private fun queue(at: Instant) {
            jdbc.update("update guest_common set purge_after = ? where id = 'guest'", Timestamp.from(at))
        }

        private fun count(from: String) = jdbc.queryForObject("select count(*) from $from", Int::class.java)!!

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

        private fun login(
            type: String,
            email: String,
            accommodationId: String? = null,
        ): String {
            val credentials =
                mapOf("type" to type, "email" to email, "password" to "correct-password-123") +
                    accommodationId?.let { mapOf("accommodationId" to it) }.orEmpty()
            val challenge = call(post("/api/authentication/otp/request"), credentials, token = null)["challengeId"].asText()
            val token =
                call(post("/api/authentication/otp/verify"), mapOf("challengeId" to challenge, "code" to mail.code(email)), token = null)
            return token["accessToken"].asText().also { startFixtureDuty(mvc, json, it) }
        }
    }
