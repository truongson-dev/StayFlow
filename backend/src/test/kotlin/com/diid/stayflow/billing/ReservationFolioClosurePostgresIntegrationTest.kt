package com.diid.stayflow.billing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.billing.application.command.BillingActor
import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.RecordPaymentCommand
import com.diid.stayflow.billing.application.command.RefundPaymentCommand
import com.diid.stayflow.billing.application.command.SettleReservationCommand
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RefundPaymentUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingIdentity
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.guest.GuestFixtures
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64

/** The legacy Booking and native Reservation callbacks share the same persisted financial account. */
@SpringBootTest
@Import(ReservationFolioClosurePostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class ReservationFolioClosurePostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val close: CloseFolioUseCase,
        private val finish: FinishReservationFolioUseCase,
        private val charge: PostChargeUseCase,
        private val pay: RecordPaymentUseCase,
        private val refund: RefundPaymentUseCase,
    ) {
        companion object {
            private val NOW = Instant.parse("2026-09-25T03:00:00Z")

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
            }

            private fun key(value: Int) = Base64.getEncoder().encodeToString(ByteArray(32) { value.toByte() })
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun folioClosureClock(): Clock = Clock.fixed(NOW, ZoneOffset.UTC)

            /** Authentication is supplied at the boundary; authorization, Billing, Finance and persistence remain real. */
            @Bean @Primary
            fun folioClosureIdentity(): BillingIdentity = BillingIdentity { BillingActor("OWNER", "owner-a", null) }
        }

        @BeforeEach fun seed() {
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                    "values ('owner-a',?,?,'Owner',true,now(),now())",
                "owner-a@example.test",
                LoginIdentityFixture.forEmail(jdbc, "owner-a@example.test", "unused"),
            )
            jdbc.execute(
                """
                insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at)
                    values ('hotel-a','owner-a','Hotel','CLOSURE','test','active','StayFlow',now(),now());
                insert into floors(id,accommodation_id,code,name,created_at,updated_at)
                    values ('floor','hotel-a','F1','Floor',now(),now());
                insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at)
                    values ('occupied','hotel-a','OCCUPIED','Occupied',now(),now());
                insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,
                    created_at,updated_at) values ('standard','hotel-a','STD','Standard',1,0,2,1,now(),now());
                """.trimIndent(),
            )
            GuestFixtures.insert(jdbc, "guest", "hotel-a", "G-CLOSURE", "Group booker")
            booking("booking-root")
            reservation("booked-stay", "booking-root", "BKA00001")
            reservation("native-stay", null, "NAT00001")
            folio("shared-folio", "booking-root")
            jdbc.execute(
                """
                insert into folio_reservations(accommodation_id,folio_id,reservation_id,money_kind)
                    values ('hotel-a','shared-folio','booked-stay','STAY'),('hotel-a','shared-folio','booked-stay','SERVICE'),
                        ('hotel-a','shared-folio','native-stay','STAY'),('hotel-a','shared-folio','native-stay','SERVICE');
                """.trimIndent(),
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
        }

        @Test fun `legacy booking closure preserves a settled account until its independent native stay departs`() {
            // Legacy checkout closes the account before its own Booking rows are finalized.
            val settled = close.execute(CloseFolioCommand("hotel-a", "booking-root"))
            assertEquals(0L, settled.balance)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals("IN_HOUSE", stayStatus("native-stay"))
            assertTrue(jdbc.queryForMap("select closed_at from folios where id='shared-folio'")["closed_at"] == null)
            jdbc.update("update reservations set status='CHECKED_OUT',checked_out_at=? where id='booked-stay'", Timestamp.from(NOW))
            finish.execute(SettleReservationCommand("hotel-a", "native-stay"))
            assertEquals("OPEN", status("shared-folio"))
            departNative()
            finish.execute(SettleReservationCommand("hotel-a", "native-stay"))
            assertEquals("CLOSED", status("shared-folio"))
            assertEquals(
                Timestamp.from(NOW),
                jdbc.queryForObject("select closed_at from folios where id='shared-folio'", Timestamp::class.java),
            )
            finish.execute(SettleReservationCommand("hotel-a", "native-stay"))
            assertEquals("CLOSED", status("shared-folio"))
            assertEquals(0, count("payments"))
            assertEquals(0, count("cash_entries"))
            assertEquals(1, count("bookings"))
        }

        @Test fun `legacy closure can still exempt its own rooms while waiting for its caller to finalize them`() {
            departNative()
            close.execute(CloseFolioCommand("hotel-a", "booking-root"))
            assertEquals("CLOSED", status("shared-folio"))
            assertEquals("IN_HOUSE", stayStatus("booked-stay"))
            assertEquals("CHECKED_OUT", stayStatus("native-stay"))
            assertEquals(0, count("payments"))
        }

        @Test fun `legacy account without membership closes independently of active stays linked to another account`() {
            booking("legacy-booking")
            folio("legacy-folio", "legacy-booking")
            close.execute(CloseFolioCommand("hotel-a", "legacy-booking"))
            assertEquals("CLOSED", status("legacy-folio"))
            assertEquals("OPEN", status("shared-folio"))
            assertEquals("IN_HOUSE", stayStatus("native-stay"))
            assertEquals(2, count("folios"))
            assertEquals(0, count("payments"))
        }

        @ParameterizedTest
        @ValueSource(strings = ["CANCELLED", "NO_SHOW"])
        fun `terminal booking fee collection commits exactly once and preserves another active native account`(terminalStatus: String) {
            terminal(terminalStatus)
            fee()
            val command = RecordPaymentCommand("hotel-a", "booking-root", "final-fee", 100_000, "CARD", null, null)
            val recorded = pay.execute(command)
            assertEquals(0L, recorded.balance)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals("IN_HOUSE", stayStatus("native-stay"))
            assertEquals(terminalStatus, jdbc.queryForObject("select status from bookings where id='booking-root'", String::class.java))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(100_000L, jdbc.queryForObject("select amount from payments", Long::class.java))
            assertEquals(100_000L, jdbc.queryForObject("select amount from cash_entries", Long::class.java))
            val replay = pay.execute(command)
            assertTrue(replay.idempotent)
            assertEquals(recorded.payment.id, replay.payment.id)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            departNative()
            finish.execute(SettleReservationCommand("hotel-a", "native-stay"))
            assertEquals("CLOSED", status("shared-folio"))
        }

        @Test fun `terminal booking fee refund commits once without closing the shared native stay account`() {
            fee()
            pay.execute(RecordPaymentCommand("hotel-a", "booking-root", "initial-fee", 100_000, "CARD", null, null))
            terminal("CANCELLED")
            // A waiver written before fee waiving was removed leaves the fee paid twice over.
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description," +
                    "quantity,unit_amount,amount,ref_type,ref_id," +
                    "origin_reservation_id,created_at,updated_at) values ('legacy-waiver','hotel-a','shared-folio','ADJUSTMENT','STAY'," +
                    "'Fee waived',1,-100000,-100000,'FEE_WAIVER','legacy-waiver','booked-stay',now(),now())",
            )
            val command = RefundPaymentCommand("hotel-a", "booking-root", "final-fee-refund", 100_000, "CARD", "Return waived fee")
            val returned = refund.execute(command)
            assertEquals(0L, returned.balance)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals("IN_HOUSE", stayStatus("native-stay"))
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals(
                0L,
                jdbc.queryForObject(
                    "select sum(case when direction='IN' then amount else -amount end) from cash_entries",
                    Long::class.java,
                ),
            )
            assertEquals(returned.payment.id, refund.execute(command).payment.id)
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals("OPEN", status("shared-folio"))
        }

        @Test fun `terminal booking payment persists while pending account services prevent automatic closure`() {
            terminal("CANCELLED")
            departNative()
            fee()
            jdbc.execute(
                """
                insert into catalog_items(id,accommodation_id,code,name,type,item_group,unit,price,created_at,updated_at)
                    values ('pending-item','hotel-a','ITEM-1','Pending service','SERVICE','FNB','Lần',1000,now(),now());
                insert into service_orders(id,accommodation_id,code,type,booking_id,status,total,created_by_actor_type,
                    created_by_actor_id,created_at,updated_at)
                    values ('pending-root-order','hotel-a','ORDER-1','FNB','booking-root','NEW',1000,'OWNER','owner-a',now(),now());
                insert into service_order_items(id,accommodation_id,order_id,item_id,item_name,qty,unit_price,line_total,created_at,has_vat)
                    values ('pending-line','hotel-a','pending-root-order','pending-item','Pending service',1,1000,1000,now(),false);
                """.trimIndent(),
            )
            val command = RecordPaymentCommand("hotel-a", "booking-root", "fee-with-order", 100_000, "CARD", null, null)
            val collected = pay.execute(command)
            assertEquals(0L, collected.balance)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals("NEW", jdbc.queryForObject("select status from service_orders where id='pending-root-order'", String::class.java))
            assertTrue(pay.execute(command).idempotent)
            val blocked =
                assertThrows(BillingOperationException::class.java) {
                    close.execute(CloseFolioCommand("hotel-a", "booking-root"))
                }
            assertEquals("BILLING_FOLIO_OPEN_SERVICE_ORDERS", blocked.code)
            assertEquals("OPEN", status("shared-folio"))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            jdbc.update(
                "update service_orders set status='CANCELLED',cancelled_at=?,cancel_reason='Guest cancelled' where id='pending-root-order'",
                Timestamp.from(NOW),
            )
            close.execute(CloseFolioCommand("hotel-a", "booking-root"))
            assertEquals("CLOSED", status("shared-folio"))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
        }

        private fun terminal(status: String) {
            jdbc.update("update bookings set status=? where id='booking-root'", status)
            jdbc.update("update reservations set status='CANCELLED' where id='booked-stay'")
        }

        private fun fee() =
            charge.execute(
                PostChargeCommand(
                    "hotel-a",
                    "booking-root",
                    "CANCELLATION_FEE",
                    "CANCELLATION",
                    "booking-root",
                    "Cancellation fee",
                    1,
                    100_000,
                    BillingActorReference("OWNER", "owner-a"),
                    originReservationId = "booked-stay",
                ),
            )

        private fun booking(id: String) {
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values (?,'hotel-a',?,'guest','DIRECT','CHECKED_IN',?,?,?,'OWNER','owner-a',now(),now())",
                id,
                id.uppercase(),
                Timestamp.from(NOW.minus(Duration.ofHours(1))),
                Timestamp.from(NOW.plus(Duration.ofDays(1))),
                Timestamp.from(NOW),
            )
        }

        private fun reservation(
            id: String,
            booking: String?,
            code: String,
        ) {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values (?,'hotel-a',?,'standard','floor','occupied',now(),now())",
                "room-$id",
                id,
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,room_type_id,rate_plan,base_amount,room_total," +
                    "status,code,starts_at,expires_at,checked_in_at,created_at,updated_at) " +
                    "values (?,?,'hotel-a',?,?,'standard','DAY',0,0,'IN_HOUSE',?,?,?,?,now(),now())",
                if (booking == null) "WALK_IN" else "BOOKING",
                id,
                booking,
                "room-$id",
                code,
                Timestamp.from(NOW.minus(Duration.ofHours(1))),
                Timestamp.from(NOW.plus(Duration.ofDays(1))),
                Timestamp.from(NOW),
            )
        }

        private fun folio(
            id: String,
            booking: String,
        ) {
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) values (?,'hotel-a',?,'OPEN',now(),now())",
                id,
                booking,
            )
        }

        /** The native stay departs: a stay without a booking is checked out exactly when its checkout is finalized (T11). */
        private fun departNative() {
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=?,checkout_finalized_at=? where id='native-stay'",
                Timestamp.from(NOW),
                Timestamp.from(NOW),
            )
        }

        private fun status(id: String) = jdbc.queryForObject("select status from folios where id=?", String::class.java, id)

        private fun stayStatus(id: String) = jdbc.queryForObject("select status from reservations where id=?", String::class.java, id)

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)
    }
