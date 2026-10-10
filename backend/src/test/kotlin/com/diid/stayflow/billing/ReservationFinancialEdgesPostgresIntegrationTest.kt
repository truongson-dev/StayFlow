package com.diid.stayflow.billing

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.command.CheckoutExtraLine
import com.diid.stayflow.billing.application.command.CheckoutLateSurchargeLine
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioCommand
import com.diid.stayflow.billing.application.command.ReplaceCheckoutChargesCommand
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.ReservationChargeCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.PreviewRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.PriceReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioMovementsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceCheckoutChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.query.FolioMovementsQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.AfterAll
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
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.nio.file.Files
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Cross-context money, transaction and tenant boundaries need the real ledger, not mocked ports. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(ReservationFinancialEdgesPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class ReservationFinancialEdgesPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: CapturedVerificationEmail,
        private val cancelFolio: CancelFolioUseCase,
        private val reinstateFolio: ReinstateFolioUseCase,
        private val postedCharges: PostChargeUseCase,
        private val priceReservation: PriceReservationUseCase,
        private val checkoutCharges: ReplaceCheckoutChargesUseCase,
        private val replaceRoomCharges: ReplaceRoomChargesUseCase,
        private val previewRoomCharges: PreviewRoomChargesUseCase,
        private val folioMovements: ReadFolioMovementsUseCase,
    ) {
        companion object {
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private const val BOOKING = "/api/booking/accommodations/hotel-a"
            private const val BILLING = "/api/billing/accommodations/hotel-a"
            private const val FINANCE = "/api/finance/accommodations/hotel-a"
            private const val INVOICES = "/api/einvoice/accommodations/hotel-a/invoices"
            private const val INVENTORY = "/api/inventory/accommodations/hotel-a"
            private const val TASKS = "/api/task/accommodations/hotel-a/tasks"
            private val media = Files.createTempDirectory("reservation-financial-edges-media-")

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
            fun financialEdgesClock(): Clock = Clock.fixed(START, ZoneOffset.UTC)
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var maid: String

        @BeforeEach fun seed() {
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (suffix in listOf("a", "b")) {
                val hotel = "hotel-$suffix"
                val email = "owner-$suffix@example.test"
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    "owner-$suffix",
                    email,
                    LoginIdentityFixture.forEmail(jdbc, email, hash),
                    "Owner $suffix",
                )
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','StayFlow',now(),now())",
                    hotel,
                    "owner-$suffix",
                    hotel,
                    hotel,
                )
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F1','Floor 1',now(),now())",
                    "floor-$hotel",
                    hotel,
                )
                for (status in listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$status-$hotel",
                        hotel,
                        status,
                        status,
                    )
                }
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                        "created_at,updated_at) values (?,?,'STD','Standard',1,0,2,1,now(),now())",
                    "type-$hotel",
                    hotel,
                )
                jdbc.update(
                    "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                        "price_overnight,created_at,updated_at) values (?,?,?,500000,100000,50000,300000,now(),now())",
                    "rate-$hotel",
                    hotel,
                    "type-$hotel",
                )
                for (code in if (suffix == "a") listOf("101", "102", "103") else listOf("201")) {
                    jdbc.update(
                        "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                            "values (?,?,?,?,?,?,now(),now())",
                        "r$code",
                        hotel,
                        code,
                        "type-$hotel",
                        "floor-$hotel",
                        "READY-$hotel",
                    )
                }
                GuestFixtures.insert(jdbc, "guest-$hotel", hotel, "G-$hotel", "Guest $hotel", phone = "0909999999")
                policy(hotel, "stay.check_in_out", """{"checkIn":"10:00","checkOut":"10:00"}""")
                policy(hotel, "finance.cash_shift_mode", """{"mode":"DAILY","businessDayClosesAt":"06:00"}""")
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("owner-a@example.test")
            otherOwner = login("owner-b@example.test")
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                    "values ('maid','hotel-a','maid@example.test','Housekeeper',true,now(),now())",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                    "values ('maid','hotel-a',?,now(),now())",
                LoginIdentityFixture.forStaff(jdbc, "maid", hash),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                    "values ('maid','hotel-a',0,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('maid','hotel-a','housekeeper')",
            )
            for (permission in listOf("task.task.read", "task.task.claim", "task.task.complete")) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('maid','hotel-a',?)",
                    permission,
                )
            }
            maid = login("maid@example.test", "STAFF")
        }

        @Test fun `concurrent payment replay creates one receipt and one cash entry`() {
            val room = receive()
            val results =
                race(4) {
                    response(post(paymentPath(room)).header("Idempotency-Key", "one-receipt"), owner, payment(100_000))
                }
            assertEquals(listOf(201), results.map { it.first }.distinct())
            assertEquals(1, results.map { it.second["payment"]["id"].asText() }.toSet().size)
            assertEquals(1, results.count { !it.second["idempotent"].asBoolean() })
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(100_000L, read(room)["folio"]["paid"].asLong())
            assertEquals(0, count("bookings"))
        }

        @Test fun `payment key binds the actual folio and reservation scope across legacy and native routes`() {
            val a = receive()
            val b = receive("r102", a.folio)
            val c = receive("r103")
            val first = pay(a, 100_000, "scope-key")
            val before = financialSnapshot()
            for (path in listOf(paymentPath(b), paymentPath(c), "$BILLING/folios/${a.folio}/payments")) {
                val rejected = call(post(path).header("Idempotency-Key", "scope-key"), owner, payment(100_000), 409)
                assertEquals("BILLING_IDEMPOTENCY_CONFLICT", rejected["code"].asText())
            }
            assertEquals(before, financialSnapshot())
            assertEquals(first["payment"], pay(a, 100_000, "scope-key")["payment"])
        }

        @Test fun `a failed cash payment rolls back the receipt and key so an explicit retry can succeed`() {
            val room = receive()
            val before = financialSnapshot()
            val denied = call(post(paymentPath(room)).header("Idempotency-Key", "cash-retry"), owner, payment(100_000, "CASH"), 409)
            assertEquals("FINANCE_SHIFT_REQUIRED", denied["code"].asText())
            assertEquals(before, financialSnapshot())
            val retried = pay(room, 100_000, "cash-retry")
            assertFalse(retried["idempotent"].asBoolean())
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
        }

        @Test fun `a room refund cannot spend the excess of another room`() {
            val a = receive()
            val b = receive("r102")
            pay(a, ownTotal(a) + 100_000, "overpaid-a")
            pay(b, ownTotal(b), "paid-b")
            val before = financialSnapshot()
            val denied = call(post(refundPath(b)).header("Idempotency-Key", "denied"), owner, refund(1), 409)
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", denied["code"].asText())
            assertEquals(before, financialSnapshot())
            call(post(refundPath(a)).header("Idempotency-Key", "refund-own"), owner, refund(100_000), 201)
            assertEquals(0L, read(a)["folio"]["balance"].asLong())
            assertEquals(100_000L, jdbc.queryForObject("select sum(amount) from payments where kind='REFUND'", Long::class.java))
        }

        @Test fun `competing refund keys cannot both consume the same last unit of overpayment`() {
            val room = receive()
            pay(room, ownTotal(room) + 100_000, "overpaid")
            val results =
                race(2) { index ->
                    response(post(refundPath(room)).header("Idempotency-Key", "refund-$index"), owner, refund(100_000))
                }
            assertEquals(listOf(201, 409), results.map { it.first }.sorted())
            assertEquals("BILLING_REFUND_EXCEEDS_OVERPAYMENT", results.single { it.first == 409 }.second["code"].asText())
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals(0L, read(room)["folio"]["balance"].asLong())
            assertEquals(100_000L, jdbc.queryForObject("select sum(amount) from payments where kind='REFUND'", Long::class.java))
        }

        @Test fun `concurrent refund replay preserves one payout`() {
            val room = receive()
            pay(room, ownTotal(room) + 100_000, "overpaid")
            val results =
                race(4) {
                    response(post(refundPath(room)).header("Idempotency-Key", "one-payout"), owner, refund(100_000))
                }
            assertEquals(listOf(201), results.map { it.first }.distinct())
            assertEquals(1, results.map { it.second["payment"]["id"].asText() }.toSet().size)
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals(0L, read(room)["folio"]["balance"].asLong())
        }

        @Test fun `native direct bill collection partial payout and unpaid credit preserve finance history without a booking`() {
            val room = receive()
            val original = ownTotal(room)
            extras(room, 200_000)
            val due = ownTotal(room)
            val credited = transfer(room, due, "company-account")
            val source = credited["payment"]["id"].asText()
            val debt = credited["payment"]["debtId"].asText()
            assertEquals(0, count("cash_entries"))
            assertTrue(jdbc.queryForMap("select booking_id from debts where id=?", debt)["booking_id"] == null)
            val collected =
                call(
                    post("$FINANCE/debts/$debt/settlements").header("Idempotency-Key", "collect-once"),
                    owner,
                    mapOf("amount" to 100_000, "method" to "BANK_TRANSFER"),
                    201,
                )
            call(
                post("$FINANCE/debts/$debt/settlements").header("Idempotency-Key", "collect-once"),
                owner,
                mapOf("amount" to 100_000, "method" to "BANK_TRANSFER"),
                201,
            )
            extras(room, null)
            assertEquals(original, ownTotal(room))
            val refundable = read(room)["folio"]["settledReceivableRefundSources"].single()
            assertEquals(source, refundable["sourcePaymentId"].asText())
            assertEquals(debt, refundable["debtId"].asText())
            assertEquals(100_000L, refundable["settledRefundable"].asLong())
            val payout = refund(100_000, "BANK_TRANSFER") + ("sourcePaymentId" to source)
            call(post(refundPath(room)).header("Idempotency-Key", "collected-refund"), owner, payout, 201)
            call(post(refundPath(room)).header("Idempotency-Key", "collected-refund"), owner, payout, 201)
            assertTrue(read(room)["folio"]["settledReceivableRefundSources"].isEmpty)
            val remainingCredit = due - original - 100_000
            call(post(refundPath(room)).header("Idempotency-Key", "unpaid-credit"), owner, refund(remainingCredit, "DIRECT_BILL"), 201)
            assertEquals("$original|0", jdbc.queryForObject("select total||'|'||settled from debts where id=?", String::class.java, debt))
            assertEquals(1, count("debt_settlements"))
            assertEquals(1, count("debt_refunds"))
            assertEquals(2, count("cash_entries"))
            assertEquals(
                0L,
                jdbc.queryForObject(
                    "select sum(case when direction='IN' then amount else -amount end) from cash_entries",
                    Long::class.java,
                ),
            )
            assertEquals(0L, read(room)["folio"]["balance"].asLong())
            assertFalse(collected.isEmpty)
            assertEquals(0, count("bookings"))
        }

        @Test fun `an uncollected native receivable cannot be paid out as cash or disguised as a collected refund`() {
            val room = receive()
            extras(room, 100_000)
            val source = transfer(room, ownTotal(room), "uncollected")["payment"]["id"].asText()
            extras(room, null)
            val before = financialSnapshot()
            for ((key, body) in listOf(
                "ordinary" to refund(1),
                "source" to (refund(1, "BANK_TRANSFER") + ("sourcePaymentId" to source)),
            )) {
                assertEquals(
                    "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                    call(post(refundPath(room)).header("Idempotency-Key", key), owner, body, 409)["code"].asText(),
                )
            }
            assertEquals(before, financialSnapshot())
            assertEquals(0, count("cash_entries"))
            assertEquals(0, count("debt_refunds"))
        }

        @Test fun `foreign folio reception rolls back identities occupancy and submission key before a valid retry`() {
            val foreign = receive("r201", token = otherOwner, hotel = "hotel-b")
            val before = financialSnapshot()
            val people = count("guest_common")
            call(
                post("$BOOKING/reservations/walk-in").header("Idempotency-Key", "foreign-folio"),
                owner,
                reception("r101") + ("sharedFolioId" to foreign.folio),
                404,
            )
            assertEquals(before, financialSnapshot())
            assertEquals(people, count("guest_common"))
            assertEquals("READY", roomStatus("r101"))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from reservation_reception_requests where accommodation_id='hotel-a'",
                    Int::class.java,
                ),
            )
            receive("r101", key = "foreign-folio")
            assertEquals("OCCUPIED", roomStatus("r101"))
        }

        @Test fun `foreign hotel cannot discover or change a reservation financial scope by substituting ids`() {
            val a = receive()
            val foreign = receive("r201", token = otherOwner, hotel = "hotel-b")
            val before = financialSnapshot()
            call(get("$BILLING/reservations/${a.id}/folio"), otherOwner, expected = 404)
            call(post(paymentPath(a)).header("Idempotency-Key", "foreign-actor"), otherOwner, payment(1), 404)
            call(post(paymentPath(a).replace(a.id, foreign.id)).header("Idempotency-Key", "foreign-reservation"), owner, payment(1), 404)
            assertEquals(before, financialSnapshot())
        }

        @Test fun `a walk-in can join a booked group without copying its deposit receipt or introducing another booking`() {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkIn" to START.toString(),
                        "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                        "status" to "CONFIRMED",
                        "rooms" to listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101")),
                    ),
                    201,
                )
            val bookingId = booked["id"].asText()
            val bookedReservation = booked["rooms"].single()["id"].asText()
            val deposit =
                call(
                    post("$BILLING/bookings/$bookingId/payments").header("Idempotency-Key", "group-deposit"),
                    owner,
                    payment(100_000),
                    201,
                )["payment"]
            call(
                post("$BOOKING/bookings/$bookingId/rooms/$bookedReservation/check-in"),
                owner,
                mapOf("people" to reception("r101")["people"]),
            )
            val folio = jdbc.queryForObject("select id from folios where booking_id=?", String::class.java, bookingId)!!
            val walkIn = receive("r102", folio)
            val combined = read(walkIn)
            assertEquals(bookingId, combined["folio"]["bookingId"].asText())
            assertEquals(setOf(bookedReservation, walkIn.id), combined["rooms"].map { it["reservationId"].asText() }.toSet())
            assertEquals(100_000L, combined["folio"]["paid"].asLong())
            assertEquals(1, count("bookings"))
            assertEquals(1, count("folios"))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            call(
                post("$BILLING/bookings/$bookingId/payments").header("Idempotency-Key", "group-deposit"),
                owner,
                payment(100_000),
                201,
            ).let { assertEquals(deposit, it["payment"]) }
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
        }

        @Test fun `reservation financial movement reads refuse a stay without a folio and leave the ledger`() {
            val mixed = mixedBooking(admitted = true)
            val before = financialSnapshot()
            val rejected =
                assertThrows(BillingOperationException::class.java) {
                    folioMovements.execute(FolioMovementsQuery("hotel-a", mixed.bookingId, START, "no-such-stay"))
                }
            assertEquals(BillingOperationFailureKind.NOT_FOUND, rejected.kind)
            assertEquals(before, financialSnapshot())
            val existing = folioMovements.execute(FolioMovementsQuery("hotel-a", mixed.bookingId, START, mixed.native.id))
            assertEquals(0L, existing.collected)
            assertEquals(0L, existing.transferred)
            assertEquals(0L, existing.refunded)
            assertEquals(before, financialSnapshot())
        }

        @Test fun `extending a booked stay retains a native companions room source and VAT`() {
            policy("hotel-a", "tax.vat", """{"enabled":true,"percent":8}""")
            val mixed = mixedBooking(admitted = true)
            val beforeSources = nativeSources(mixed.native)
            val before = read(mixed.native)
            val nativeTotal = ownTotal(mixed.native)
            call(
                post("$BOOKING/reservations/${mixed.bookedReservationId}/extend"),
                owner,
                mapOf("checkOut" to START.plus(Duration.ofDays(2)).toString()),
            )
            val after = read(mixed.native)
            assertEquals(beforeSources, nativeSources(mixed.native))
            assertEquals(nativeTotal, ownTotal(mixed.native))
            assertTrue(after["folio"]["total"].asLong() > before["folio"]["total"].asLong())
            val bookedSource =
                after["folio"]["charges"].single {
                    it["type"].asText() == "ROOM" &&
                        it["refId"].asText() == mixed.bookedReservationId
                }
            val preview =
                previewRoomCharges.preview(
                    ReplaceRoomChargesCommand(
                        "hotel-a",
                        mixed.bookingId,
                        listOf(
                            RoomChargeLine(
                                mixed.bookedReservationId,
                                bookedSource["description"].asText(),
                                bookedSource["amount"].asLong(),
                            ),
                        ),
                        null,
                    ),
                    emptyList(),
                )
            assertEquals(after["folio"]["total"].asLong(), preview.total)
            assertEquals(after, read(mixed.native))
        }

        @Test fun `booking cancellation reinstatement and fee waiver preserve native consumption and shared account adjustments`() {
            policy("hotel-a", "tax.vat", """{"enabled":true,"percent":8}""")
            val mixed = mixedBooking(admitted = false)
            postedCharges.execute(
                PostChargeCommand(
                    "hotel-a",
                    null,
                    "CANCELLATION_FEE",
                    "RESERVATION",
                    mixed.native.id,
                    "Native compensation",
                    1,
                    10_000,
                    reservationId = mixed.native.id,
                ),
            )
            val corrected =
                call(
                    post("$BILLING/folios/${mixed.native.folio}/adjustments").header("Idempotency-Key", "shared-price-correction"),
                    owner,
                    mapOf("amount" to 1_000, "reason" to "Shared account correction", "reservationId" to mixed.bookedReservationId),
                    201,
                )
            val adjustment = corrected["charges"].single { it["refType"].asText() == "FOLIO_ADJUSTMENT" }
            val beforeSources = nativeSources(mixed.native)
            val actor = BillingActorReference("OWNER", "owner-a")
            cancelFolio.execute(CancelFolioCommand("hotel-a", mixed.bookingId, true, "Booked cancellation fee", actor))
            val cancelled = read(mixed.native)
            assertEquals("OPEN", cancelled["folio"]["status"].asText())
            assertEquals(beforeSources, nativeSources(mixed.native))
            assertTrue(cancelled["folio"]["charges"].any { it == adjustment })
            reinstateFolio.execute(ReinstateFolioCommand("hotel-a", mixed.bookingId, START, actor, emptySet()))
            replaceRoomCharges.execute(
                ReplaceRoomChargesCommand(
                    "hotel-a",
                    mixed.bookingId,
                    listOf(RoomChargeLine(mixed.bookedReservationId, "Restored booked room", 500_000)),
                    null,
                ),
            )
            val restored = read(mixed.native)
            assertEquals(beforeSources, nativeSources(mixed.native))
            assertTrue(restored["folio"]["charges"].any { it == adjustment })
            assertEquals(
                listOf("Native compensation"),
                restored["folio"]["charges"]
                    .filter { it["type"].asText() == "CANCELLATION_FEE" }
                    .map { it["description"].asText() },
            )
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, mixed.native.id))
        }

        @Test fun `legacy checkout extras and late surcharge replacement do not erase a native companions consumed charges`() {
            policy("hotel-a", "tax.vat", """{"enabled":true,"percent":8}""")
            val mixed = mixedBooking(admitted = true)
            extras(mixed.native, 10_000)
            val actor = BillingActorReference("OWNER", "owner-a")
            priceReservation.execute(
                ReservationChargeCommand("hotel-a", mixed.native.id, "SURCHARGE", "Native late fee", 15_000, actor, "LATE_CHECK_OUT"),
            )
            val beforeSources = nativeSources(mixed.native)
            val nativeTotal = ownTotal(mixed.native)
            checkoutCharges.execute(
                ReplaceCheckoutChargesCommand(
                    "hotel-a",
                    mixed.bookingId,
                    listOf(CheckoutExtraLine("Booked minibar", 1, 2_000, bookingRoomId = mixed.bookedReservationId)),
                    listOf(CheckoutLateSurchargeLine(mixed.bookedReservationId, 5_000)),
                    "Booked late fee",
                    actor,
                ),
            )
            checkoutCharges.execute(
                ReplaceCheckoutChargesCommand(
                    "hotel-a",
                    mixed.bookingId,
                    listOf(CheckoutExtraLine("Booked minibar corrected", 1, 3_000, bookingRoomId = mixed.bookedReservationId)),
                    emptyList(),
                    "Booked late fee",
                    actor,
                ),
            )
            checkoutCharges.execute(
                ReplaceCheckoutChargesCommand(
                    "hotel-a",
                    mixed.bookingId,
                    emptyList(),
                    emptyList(),
                    "Booked late fee",
                    actor,
                    keepExtras = true,
                ),
            )
            assertEquals(beforeSources, nativeSources(mixed.native))
            assertEquals(nativeTotal, ownTotal(mixed.native))
            val charges = read(mixed.native)["folio"]["charges"]
            assertEquals("ROOM_CHECKOUT_EXTRA", charges.single { it["description"].asText() == "Minibar" }["refType"].asText())
            assertTrue(charges.single { it["description"].asText() == "Booked minibar corrected" }["refType"].isNull)
            assertEquals(15_000L, charges.single { it["description"].asText() == "Native late fee" }["amount"].asLong())
        }

        @Test fun `booking adjustment allowance cannot spend a native companions room price`() {
            val mixed = mixedBooking(admitted = false)
            val before = financialSnapshot()
            val denied =
                call(
                    post("$BILLING/bookings/${mixed.bookingId}/folio/adjustments").header("Idempotency-Key", "overspend-booked-room"),
                    owner,
                    mapOf("amount" to -600_000, "reason" to "Commercial booking correction"),
                    409,
                )
            assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", denied["code"].asText())
            assertEquals(before, financialSnapshot())
        }

        @Test fun `a checkout clerk without financial read cannot erase extras recorded by another receptionist`() {
            val room = receive()
            extras(room, 10_000)
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                    "values ('maid','hotel-a','booking.stay.check_out')",
            )
            jdbc.update("update authorization_staff_access set revision=revision+1 where staff_id='maid' and accommodation_id='hotel-a'")
            call(get("$BILLING/reservations/${room.id}/folio"), maid, expected = 403)
            val before = financialSnapshot()
            val rejected =
                call(
                    post("$BOOKING/reservations/${room.id}/checkout"),
                    maid,
                    reviewFor(room, changingExtras = true) + mapOf("extras" to emptyList<Any>(), "confirmEarlyDeparture" to true),
                    403,
                )
            assertEquals("BOOKING_FORBIDDEN", rejected["code"].asText())
            assertEquals(before, financialSnapshot())
            assertEquals(1, read(room)["folio"]["charges"].count { it["type"].asText() == "EXTRA" })
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, room.id))
        }

        @Test fun `changing checkout extra to tax exempt preserves its source id and persists the new captured tax treatment`() {
            policy("hotel-a", "tax.vat", """{"enabled":true,"percent":8}""")
            val room = receive()
            extras(room, 10_000)
            val before = read(room)
            val source = before["folio"]["charges"].single { it["type"].asText() == "EXTRA" }
            assertEquals(8, source["vatPercent"].asInt())
            assertEquals(800L, source["vatAmount"].asLong())
            val updated =
                call(
                    post("$BOOKING/reservations/${room.id}/checkout"),
                    owner,
                    reviewFor(room, changingExtras = true) +
                        mapOf(
                            "confirmEarlyDeparture" to true,
                            "extras" to
                                listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 10_000, "vat" to "NONE")),
                        ),
                )
            assertEquals("PAYMENT_REQUIRED", updated["state"].asText())
            val current = read(room)
            val extra = current["folio"]["charges"].single { it["type"].asText() == "EXTRA" }
            assertEquals(source["id"], extra["id"])
            assertTrue(extra["vatPercent"].isNull)
            assertEquals(0L, extra["vatAmount"].asLong())
            assertEquals(before["folio"]["total"].asLong() - 800L, current["folio"]["total"].asLong())
            assertEquals(0, count("payments"))
        }

        @Test fun `one folio has one invoice with all its rooms, and a separate folio has its own`() {
            val a = receive()
            receive("r102", a.folio)
            val c = receive("r103")
            val shared = invoice(a)
            val own = invoice(c)
            assertEquals(a.folio, shared["folioId"].asText())
            assertEquals(c.folio, own["folioId"].asText())
            assertTrue(shared["bookingId"].isNull)
            assertEquals(read(a)["folio"]["total"].asLong(), shared["total"].asLong())
            assertEquals(read(c)["folio"]["total"].asLong(), own["total"].asLong())
            assertEquals(2, count("einvoices"))
            assertEquals(0, count("bookings"))
            assertEquals(0, count("payments"))
        }

        @Test fun `an issued invoice protects its covered extra while unrelated new consumption remains postable`() {
            val a = receive()
            val b = receive("r102")
            extras(a, 10_000)
            val coveredExtra = read(a)["folio"]["charges"].single { it["type"].asText() == "EXTRA" }
            val created = invoice(a)
            assertTrue(created["lines"].any { it["refType"].asText() == "EXTRA" && it["refId"] == coveredExtra["id"] })
            val id = created["id"].asText()
            val exported = mvc.perform(get("$INVOICES/$id/export").header("Authorization", "Bearer $owner")).andReturn().response
            assertEquals(200, exported.status)
            val issued = call(post("$INVOICES/$id/manual-issued"), owner, mapOf("serial" to "1C26TYY", "invoiceNo" to "12"))
            assertEquals("ISSUED", issued["status"].asText())
            val before = financialSnapshot()
            val blocked =
                call(
                    post("$BOOKING/reservations/${a.id}/checkout"),
                    owner,
                    reviewFor(a, changingExtras = true) +
                        mapOf(
                            "extras" to
                                listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 20_000, "vat" to "HOTEL_RATE")),
                        ),
                    409,
                )
            assertEquals("BILLING_INVOICE_SCOPE_LOCKED", blocked["code"].asText())
            assertEquals(before, financialSnapshot())
            extras(b, 10_000)
            assertEquals(issued["total"], call(get("$INVOICES/$id"), owner)["total"])
            assertEquals(issued["lines"], call(get("$INVOICES/$id"), owner)["lines"])
            assertEquals(10_000L, read(a)["folio"]["charges"].single { it["id"] == coveredExtra["id"] }["amount"].asLong())
        }

        @Test fun `service order list scopes a native stay before pagination`() {
            val a = receive()
            val b = receive("r102", a.folio)
            val item = goods(10)
            val first = call(post("$INVENTORY/service-orders"), owner, deskOrder(a, item, serveNow = false), 201)
            call(post("$INVENTORY/service-orders"), owner, deskOrder(b, item, serveNow = false), 201)
            val second = call(post("$INVENTORY/service-orders"), owner, deskOrder(a, item, serveNow = false), 201)
            val page0 = call(get("$INVENTORY/service-orders?reservationId=${a.id}&size=1&page=0"), owner)
            val page1 = call(get("$INVENTORY/service-orders?reservationId=${a.id}&size=1&page=1"), owner)
            assertTrue(page0["hasNext"].asBoolean())
            assertFalse(page1["hasNext"].asBoolean())
            assertEquals(setOf(first["id"], second["id"]), (page0["items"] + page1["items"]).map { it["id"] }.toSet())
            assertTrue(call(get("$INVENTORY/service-orders?reservationId=missing"), owner)["items"].isEmpty)
            assertTrue(call(get("$INVENTORY/service-orders?reservationId=${a.id}&bookingId=missing"), owner)["items"].isEmpty)
        }

        @Test fun `native desk order blocks only its own room departure until its open order is cancelled`() {
            val a = receive()
            val b = receive("r102")
            val item = goods(10)
            val placed = call(post("$INVENTORY/service-orders"), owner, deskOrder(a, item, serveNow = false), 201)
            assertTrue(placed["bookingId"].isNull)
            assertEquals(a.id, placed["reservationId"].asText())
            val denied =
                call(
                    post("$BOOKING/reservations/${a.id}/checkout"),
                    owner,
                    reviewFor(a) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                    409,
                )
            assertEquals("BOOKING_CHECKOUT_OPEN_ROOM_ORDERS", denied["code"].asText())
            val sibling =
                call(
                    post("$BOOKING/reservations/${b.id}/checkout"),
                    owner,
                    reviewFor(b) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )
            assertEquals("PAYMENT_REQUIRED", sibling["state"].asText())
            call(post("$INVENTORY/service-orders/${placed["id"].asText()}/cancel"), owner, mapOf("reason" to "Guest changed their mind"))
            val retried =
                call(
                    post("$BOOKING/reservations/${a.id}/checkout"),
                    owner,
                    reviewFor(a) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )
            assertEquals("PAYMENT_REQUIRED", retried["state"].asText())
            assertEquals(10, stock(item))
            assertEquals(0, count("payments"))
            assertEquals(0, count("bookings"))
        }

        @Test fun `concurrent served native orders charge stock and the correct reservation once without a POS receipt`() {
            val a = receive()
            val b = receive("r102")
            val item = goods(10)
            val beforeA = ownTotal(a)
            val beforeB = ownTotal(b)
            val results =
                race(4) {
                    response(post("$INVENTORY/service-orders").header("Idempotency-Key", "serve-once"), owner, deskOrder(a, item))
                }
            assertEquals(listOf(201), results.map { it.first }.distinct())
            assertEquals(1, results.map { it.second["id"].asText() }.toSet().size)
            assertEquals(1, count("service_orders"))
            assertEquals(9, stock(item))
            assertEquals(beforeA + 20_000, ownTotal(a))
            assertEquals(beforeB, ownTotal(b))
            assertEquals(1, jdbc.queryForObject("select count(*) from folio_charges where type='SERVICE'", Int::class.java))
            assertEquals(0, count("cash_entries"))
            assertEquals(0, count("payments"))
            val rejected = call(post("$INVENTORY/service-orders").header("Idempotency-Key", "serve-once"), owner, deskOrder(b, item), 409)
            assertEquals("INVENTORY_IDEMPOTENCY_CONFLICT", rejected["code"].asText())
            assertEquals(9, stock(item))
            assertEquals(beforeB, ownTotal(b))
        }

        @Test fun `a new service consumed after interim invoicing posts once without rewriting the issued invoice`() {
            val room = receive()
            val item = goods(10)
            val id = invoice(room)["id"].asText()
            assertEquals(
                200,
                mvc
                    .perform(get("$INVOICES/$id/export").header("Authorization", "Bearer $owner"))
                    .andReturn()
                    .response.status,
            )
            val issued = call(post("$INVOICES/$id/manual-issued"), owner, mapOf("serial" to "1C26TYY", "invoiceNo" to "20"))
            val movements = count("inventory_movements")
            val sales = count("inventory_service_sale_entries")
            val before = ownTotal(room)
            val placed =
                call(
                    post("$INVENTORY/service-orders").header("Idempotency-Key", "after-interim-invoice"),
                    owner,
                    deskOrder(room, item),
                    201,
                )
            val replay =
                call(
                    post("$INVENTORY/service-orders").header("Idempotency-Key", "after-interim-invoice"),
                    owner,
                    deskOrder(room, item),
                    201,
                )
            assertEquals(placed["id"], replay["id"])
            assertEquals(9, stock(item))
            assertEquals(1, count("service_orders"))
            assertEquals(movements + 1, count("inventory_movements"))
            assertEquals(sales + 1, count("inventory_service_sale_entries"))
            assertEquals(before + 20_000L, ownTotal(room))
            val current = call(get("$INVOICES/$id"), owner)
            assertEquals("ISSUED", current["status"].asText())
            assertEquals(issued["lines"], current["lines"])
            assertEquals(issued["total"], current["total"])
            assertEquals(0, count("payments"))
        }

        @Test fun `cancelling a service already captured on an issued invoice rolls back stock journal and covered source changes`() {
            val room = receive()
            val item = goods(10)
            val placed =
                call(post("$INVENTORY/service-orders").header("Idempotency-Key", "covered-service"), owner, deskOrder(room, item), 201)
            val source = read(room)["folio"]["charges"].single { it["type"].asText() == "SERVICE" }
            val created = invoice(room)
            assertTrue(created["lines"].any { it["refType"].asText() == "SERVICE" && it["refId"] == source["id"] })
            val id = created["id"].asText()
            assertEquals(
                200,
                mvc
                    .perform(get("$INVOICES/$id/export").header("Authorization", "Bearer $owner"))
                    .andReturn()
                    .response.status,
            )
            val issued = call(post("$INVOICES/$id/manual-issued"), owner, mapOf("serial" to "1C26TYY", "invoiceNo" to "21"))
            val before = financialSnapshot()
            val orderBefore = jdbc.queryForList("select row_to_json(t)::text as value from service_orders t order by id")
            val movements = count("inventory_movements")
            val sales = count("inventory_service_sale_entries")
            val rejected =
                call(
                    post("$INVENTORY/service-orders/${placed["id"].asText()}/cancel"),
                    owner,
                    mapOf(
                        "reason" to "Consumed item correction",
                        "stockDisposition" to
                            mapOf(
                                "reason" to "Physical return",
                                "items" to listOf(mapOf("itemId" to item, "returnedQty" to 1, "consumedQty" to 0, "wastedQty" to 0)),
                            ),
                    ),
                    409,
                )
            assertEquals("BILLING_INVOICE_SCOPE_LOCKED", rejected["code"].asText())
            assertEquals(before, financialSnapshot())
            assertEquals(orderBefore, jdbc.queryForList("select row_to_json(t)::text as value from service_orders t order by id"))
            assertEquals(9, stock(item))
            assertEquals(movements, count("inventory_movements"))
            assertEquals(sales, count("inventory_service_sale_entries"))
            val current = call(get("$INVOICES/$id"), owner)
            assertEquals(issued["lines"], current["lines"])
            assertEquals(issued["total"], current["total"])
        }

        @Test fun `native guest cash reception rolls back on audit failure and cannot collide with a client receipt key`() {
            val room = receive()
            val item = goods(10)
            val ordered = guestOrder(room, item, "CASH", 1, "cash-order")
            deliver(ordered)
            val id = ordered["id"].asText()
            val pending = call(get("$INVENTORY/service-orders/guest-cash"), owner).single()
            assertTrue(pending["bookingId"].isNull)
            val blocked =
                call(
                    post("$BOOKING/reservations/${room.id}/checkout"),
                    owner,
                    reviewFor(room) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                    409,
                )
            assertEquals("BOOKING_CHECKOUT_CASH_PENDING", blocked["code"].asText())
            val before = financialSnapshot()
            assertEquals(
                "FINANCE_SHIFT_REQUIRED",
                call(post("$INVENTORY/service-orders/$id/cash-received"), owner, expected = 409)["code"].asText(),
            )
            assertEquals(before, financialSnapshot())
            call(post("$FINANCE/cash-shifts"), owner, mapOf("openingCash" to 0), 201)
            jdbc.execute(
                "alter table hotel_audit_events add constraint financial_edges_cash_audit check (action_code <> 'service.cash_received')",
            )
            try {
                call(post("$INVENTORY/service-orders/$id/cash-received"), owner, expected = 409)
                assertEquals(before, financialSnapshot())
                assertTrue(call(get("$INVENTORY/service-orders/$id"), owner)["cash"]["paymentId"].isNull)
            } finally {
                jdbc.execute("alter table hotel_audit_events drop constraint financial_edges_cash_audit")
            }
            val client = pay(room, 20_000, "guest-cash:$id")["payment"]["id"].asText()
            val received = call(post("$INVENTORY/service-orders/$id/cash-received"), owner)
            val internal = received["cash"]["paymentId"].asText()
            assertFalse(client == internal)
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals(client, pay(room, 20_000, "guest-cash:$id")["payment"]["id"].asText())
            val replay = call(post("$INVENTORY/service-orders/$id/cash-received"), owner, expected = 409)
            assertEquals("INVENTORY_ORDER_CASH_NOT_PENDING", replay["code"].asText())
            assertEquals(2, count("payments"))
            assertEquals(2, count("cash_entries"))
            assertEquals(9, stock(item))
            assertEquals(0, count("bookings"))
        }

        @Test fun `native guest stock shortage rolls back its task and process writes and leaves the key available`() {
            val room = receive()
            val item = goods(1)
            val case = call(post("/api/analytic/accommodations/hotel-a/guest-service-requests"), room.guest, expected = 201)
            val body = guestOrderBody(item, "ROOM", 2, case)
            val events = count("diflow_outbox")
            val tasks = count("requests")
            val movements = count("inventory_movements")
            val before = financialSnapshot()
            val rejected = call(post("$INVENTORY/guest/orders").header("Idempotency-Key", "stock-retry"), room.guest, body, 409)
            assertEquals("INVENTORY_ORDER_STOCK_SHORT", rejected["code"].asText())
            assertEquals(1, stock(item))
            assertEquals(0, count("service_orders"))
            assertEquals(tasks, count("requests"))
            assertEquals(events, count("diflow_outbox"))
            assertEquals(movements, count("inventory_movements"))
            assertEquals(before, financialSnapshot())
            val retried =
                call(
                    post("$INVENTORY/guest/orders").header("Idempotency-Key", "stock-retry"),
                    room.guest,
                    guestOrderBody(item, "ROOM", 1, case),
                    201,
                )
            assertEquals("NEW", retried["status"].asText())
            assertEquals(0, stock(item))
            assertEquals(1, count("service_orders"))
        }

        @Test fun `checkout committing ahead of a concurrent new room order prevents a stranded order after departure`() {
            val room = receive()
            val item = goods(10)
            pay(room, ownTotal(room), "settled-before-race")
            val gate = 1_936_522_713L
            val executor = Executors.newFixedThreadPool(2)
            jdbc.execute(
                """
                create function financial_edges_checkout_gate() returns trigger language plpgsql as ${'$'}${'$'}
                begin perform pg_advisory_xact_lock($gate); return NEW; end ${'$'}${'$'};
                create trigger financial_edges_checkout_gate before update of status on reservations
                    for each row when (NEW.status='CHECKED_OUT' and OLD.status is distinct from NEW.status)
                    execute function financial_edges_checkout_gate();
                """.trimIndent(),
            )
            try {
                requireNotNull(jdbc.dataSource).connection.use { connection ->
                    connection.createStatement().use { it.execute("select pg_advisory_lock($gate)") }
                    try {
                        val checkout =
                            executor.submit<Pair<Int, JsonNode>> {
                                response(
                                    post("$BOOKING/reservations/${room.id}/checkout"),
                                    owner,
                                    reviewFor(room) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                                )
                            }
                        awaitDatabaseWait("select exists(select 1 from pg_locks where locktype='advisory' and objid=$gate and not granted)")
                        val order =
                            executor.submit<Pair<Int, JsonNode>> {
                                response(post("$INVENTORY/service-orders"), owner, deskOrder(room, item, serveNow = false))
                            }
                        // Observe a real blocked DB transaction before releasing checkout; no scheduling sleep decides the winner.
                        awaitDatabaseWait(
                            "select exists(select 1 from pg_locks where not granted and not (locktype='advisory' and objid=$gate))",
                        )
                        connection.createStatement().use { it.execute("select pg_advisory_unlock($gate)") }
                        val departed = checkout.get(30, TimeUnit.SECONDS)
                        assertEquals(200, departed.first)
                        assertEquals("CHECKED_OUT", departed.second["state"].asText())
                        val rejected = order.get(30, TimeUnit.SECONDS)
                        assertEquals(409, rejected.first)
                        assertEquals("INVENTORY_ORDER_RESERVATION_NOT_IN_HOUSE", rejected.second["code"].asText())
                    } finally {
                        connection.createStatement().use { it.execute("select pg_advisory_unlock($gate)") }
                    }
                }
            } finally {
                executor.shutdownNow()
                assertTrue(executor.awaitTermination(30, TimeUnit.SECONDS))
                jdbc.execute("drop trigger financial_edges_checkout_gate on reservations; drop function financial_edges_checkout_gate()")
            }
            assertEquals(0, count("service_orders"))
            assertEquals(10, stock(item))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(0, jdbc.queryForObject("select count(*) from folio_charges where type='SERVICE'", Int::class.java))
            assertEquals("DIRTY", roomStatus("r101"))
        }

        @Test fun `an order on a one-room booking charges that room while a walk-in companion shares its folio`() {
            val (booking, a, _) = mixedGroup()
            val served = rootOrder(booking, goods(10)) + ("serveNow" to true)
            call(post("$INVENTORY/service-orders").header("Idempotency-Key", "mixed-root-served"), owner, served, 201)
            assertEquals(
                a.id,
                jdbc.queryForObject("select origin_reservation_id from folio_charges where type='SERVICE'", String::class.java),
            )
        }

        @Test fun `unscoped booking orders block only the final mixed folio departure and roll back its checkout effects`() {
            val (booking, a, b) = mixedGroup()
            val item = goods(10)
            // New orders on this folio must name a room; one placed before that rule stays on the booking.
            val placed = call(post("$INVENTORY/service-orders"), owner, roomOrder(b.id, item), 201)
            jdbc.update("update service_orders set reservation_id=null, booking_id=? where id=?", booking, placed["id"].asText())
            assertEquals("CHECKED_OUT", checkout(a)["state"].asText())
            // The booking's only room left; the walk-in companion keeps the shared folio open.
            assertEquals("CHECKED_OUT", jdbc.queryForObject("select status from bookings where id=?", String::class.java, booking))
            assertEquals("OPEN", read(b)["folio"]["status"].asText())
            val balance = read(b)["folio"]["balance"].asLong()
            pay(b, balance, "settle-mixed-root", scoped = false)
            val before = financialSnapshot()
            val rejected =
                call(
                    post("$BOOKING/reservations/${b.id}/checkout"),
                    owner,
                    reviewFor(b) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                    409,
                )
            assertEquals("BILLING_FOLIO_OPEN_SERVICE_ORDERS", rejected["code"].asText())
            assertEquals(before, financialSnapshot())
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, b.id))
            assertTrue(jdbc.queryForMap("select checkout_finalized_at from reservations where id=?", b.id)["checkout_finalized_at"] == null)
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals("OPEN", read(b)["folio"]["status"].asText())
            call(get("$INVENTORY/guest/items"), b.guest)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from requests where reservation_id=? and origin='checkout_finalized'",
                    Int::class.java,
                    b.id,
                ),
            )
            call(post("$INVENTORY/service-orders/${placed["id"].asText()}/cancel"), owner, mapOf("reason" to "Guest cancelled"))
            assertEquals("CHECKED_OUT", checkout(b)["state"].asText())
            assertEquals("CLOSED", read(b)["folio"]["status"].asText())
            assertEquals("DIRTY", roomStatus("r102"))
            assertEquals(10, stock(item))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(1, count("bookings"))
        }

        @Test fun `the last booked room leaving through reservation checkout ends its booking`() {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkIn" to START.toString(),
                        "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                        "status" to "CONFIRMED",
                        "rooms" to listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) },
                    ),
                    201,
                )
            val booking = booked["id"].asText()
            val (a, b) =
                booked["rooms"].map { row ->
                    val room = row["roomId"].asText()
                    val checked =
                        call(
                            post("$BOOKING/bookings/$booking/rooms/${row["id"].asText()}/check-in"),
                            owner,
                            mapOf("people" to reception(room)["people"]),
                        )
                    val folio = jdbc.queryForObject("select id from folios where booking_id=?", String::class.java, booking)!!
                    Stay(row["id"].asText(), folio, checked["guestCredential"]["accessToken"].asText())
                }
            pay(a, read(a)["folio"]["balance"].asLong(), "settle-booked-pair", scoped = false)

            fun status() = jdbc.queryForObject("select status from bookings where id=?", String::class.java, booking)

            assertEquals("CHECKED_OUT", checkout(a)["state"].asText())
            assertEquals("CHECKED_IN", status())
            assertEquals("CHECKED_OUT", checkout(b)["state"].asText())

            assertEquals("CHECKED_OUT", status())
            assertEquals("CLOSED", read(b)["folio"]["status"].asText())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from booking_history where booking_id=? and action='checked_out'",
                    Int::class.java,
                    booking,
                ),
            )
            assertTrue(
                jdbc.queryForObject(
                    "select count(*) > 0 from guest_common where booking_id=? and purge_after is not null",
                    Boolean::class.java,
                    booking,
                ) == true,
            )
            // The stuck path the desk hit: nothing is left for the whole-booking workflow to finalize.
            assertEquals(
                "BOOKING_INVALID_STATE",
                call(post("$BOOKING/bookings/$booking/checkout/initiate"), owner, null, 409)["code"].asText(),
            )
        }

        @Test fun `final mixed folio closure serializes a new booking root order and rejects the insert after closure`() {
            val (booking, a, b) = mixedGroup()
            val item = goods(10)
            assertEquals("CHECKED_OUT", checkout(a)["state"].asText())
            pay(b, read(b)["folio"]["balance"].asLong(), "settle-close-race", scoped = false)
            val gate = 1_936_522_714L
            val executor = Executors.newFixedThreadPool(2)
            jdbc.execute(
                """
                create function financial_edges_folio_gate() returns trigger language plpgsql as ${'$'}${'$'}
                begin perform pg_advisory_xact_lock($gate); return NEW; end ${'$'}${'$'};
                create trigger financial_edges_folio_gate before update of status on folios
                    for each row when (NEW.status='CLOSED' and OLD.status is distinct from NEW.status)
                    execute function financial_edges_folio_gate();
                """.trimIndent(),
            )
            try {
                requireNotNull(jdbc.dataSource).connection.use { connection ->
                    connection.createStatement().use { it.execute("select pg_advisory_lock($gate)") }
                    try {
                        val departure =
                            executor.submit<Pair<Int, JsonNode>> {
                                response(
                                    post("$BOOKING/reservations/${b.id}/checkout"),
                                    owner,
                                    reviewFor(b) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                                )
                            }
                        awaitDatabaseWait("select exists(select 1 from pg_locks where locktype='advisory' and objid=$gate and not granted)")
                        val order =
                            executor.submit<Pair<Int, JsonNode>> {
                                response(post("$INVENTORY/service-orders"), owner, rootOrder(booking, item))
                            }
                        awaitDatabaseWait(
                            "select exists(select 1 from pg_locks where not granted and not (locktype='advisory' and objid=$gate))",
                        )
                        connection.createStatement().use { it.execute("select pg_advisory_unlock($gate)") }
                        val closed = departure.get(30, TimeUnit.SECONDS)
                        assertEquals(200, closed.first)
                        assertEquals("CHECKED_OUT", closed.second["state"].asText())
                        val rejected = order.get(30, TimeUnit.SECONDS)
                        assertEquals(409, rejected.first)
                        assertEquals("BILLING_FOLIO_CLOSED", rejected.second["code"].asText())
                    } finally {
                        connection.createStatement().use { it.execute("select pg_advisory_unlock($gate)") }
                    }
                }
            } finally {
                executor.shutdownNow()
                assertTrue(executor.awaitTermination(30, TimeUnit.SECONDS))
                jdbc.execute("drop trigger financial_edges_folio_gate on folios; drop function financial_edges_folio_gate()")
            }
            assertEquals("CLOSED", read(b)["folio"]["status"].asText())
            assertEquals(0, count("service_orders"))
            assertEquals(10, stock(item))
            assertEquals(1, count("payments"))
            assertEquals(1, count("cash_entries"))
            assertEquals(1, count("bookings"))
        }

        private fun mixedGroup(): Triple<String, Stay, Stay> {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkIn" to START.toString(),
                        "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                        "status" to "CONFIRMED",
                        "rooms" to listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101")),
                    ),
                    201,
                )
            val booking = booked["id"].asText()
            val id = booked["rooms"].single()["id"].asText()
            val checked =
                call(
                    post("$BOOKING/bookings/$booking/rooms/$id/check-in"),
                    owner,
                    mapOf("people" to reception("r101")["people"]),
                )
            val folio = jdbc.queryForObject("select id from folios where booking_id=?", String::class.java, booking)!!
            return Triple(booking, Stay(id, folio, checked["guestCredential"]["accessToken"].asText()), receive("r102", folio))
        }

        private fun roomOrder(
            reservation: String,
            item: String,
        ): Map<String, Any?> =
            mapOf(
                "type" to "FNB",
                "reservationId" to reservation,
                "serveNow" to false,
                "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
            )

        private fun rootOrder(
            booking: String,
            item: String,
        ): Map<String, Any?> =
            mapOf(
                "type" to "FNB",
                "bookingId" to booking,
                "serveNow" to false,
                "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
            )

        private fun checkout(room: Stay) =
            call(
                post("$BOOKING/reservations/${room.id}/checkout"),
                owner,
                reviewFor(room) + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
            )

        private fun awaitDatabaseWait(sql: String) {
            val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
            while (System.nanoTime() < end) {
                if (jdbc.queryForObject(sql, Boolean::class.java) == true) return
                Thread.sleep(20)
            }
            assertTrue(false, "Expected transaction did not reach its database lock")
        }

        private fun goods(stock: Int): String {
            val item =
                call(
                    post("$INVENTORY/items"),
                    owner,
                    mapOf("name" to "Cola", "type" to "GOODS", "group" to "FNB", "unit" to "lon", "price" to 20_000, "lowThreshold" to 0),
                    201,
                )["id"].asText()
            val receipt =
                call(
                    post("$INVENTORY/documents"),
                    owner,
                    mapOf("type" to "IN", "lines" to listOf(mapOf("itemId" to item, "qty" to stock, "unitCost" to 0))),
                    201,
                )
            call(post("$INVENTORY/documents/${receipt["id"].asText()}/post"), owner)
            return item
        }

        private fun stock(id: String) = jdbc.queryForObject("select stock from catalog_items where id=?", Int::class.java, id)

        private fun deskOrder(
            room: Stay,
            item: String,
            serveNow: Boolean = true,
        ): Map<String, Any?> =
            mapOf(
                "type" to "FNB",
                "reservationId" to room.id,
                "serveNow" to serveNow,
                "items" to listOf(mapOf("itemId" to item, "qty" to 1)),
            )

        private fun guestOrder(
            room: Stay,
            item: String,
            settlement: String,
            qty: Int,
            key: String,
        ): JsonNode {
            val case = call(post("/api/analytic/accommodations/hotel-a/guest-service-requests"), room.guest, expected = 201)
            return call(
                post("$INVENTORY/guest/orders").header("Idempotency-Key", key),
                room.guest,
                guestOrderBody(item, settlement, qty, case),
                201,
            )
        }

        private fun guestOrderBody(
            item: String,
            settlement: String,
            qty: Int,
            case: JsonNode,
        ): Map<String, Any?> =
            mapOf(
                "settlement" to settlement,
                "items" to listOf(mapOf("itemId" to item, "qty" to qty)),
                "processId" to case["processId"].asText(),
                "processVersion" to case["processVersion"].asInt(),
                "caseId" to case["caseId"].asText(),
            )

        private fun deliver(order: JsonNode) {
            val task = order["taskId"].asText()
            call(post("$TASKS/$task/claim"), maid)
            val pixel = requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.png")).use { it.readBytes() }
            val evidence = MockMultipartFile("file", "evidence.png", "image/png", pixel)
            call(multipart("$TASKS/$task/attachments").file(evidence).param("purpose", "evidence"), maid, expected = 201)
            assertEquals("completed", call(post("$TASKS/$task/complete").param("cashCollected", "true"), maid)["status"].asText())
        }

        private fun invoice(room: Stay): JsonNode =
            call(post(INVOICES), owner, mapOf("folioId" to room.folio, "buyerName" to "Test buyer"), 201)

        private data class Stay(
            val id: String,
            val folio: String,
            val guest: String,
        )

        private data class MixedBooking(
            val bookingId: String,
            val bookedReservationId: String,
            val native: Stay,
        )

        private fun mixedBooking(admitted: Boolean): MixedBooking {
            val booked =
                call(
                    post("$BOOKING/bookings"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkIn" to START.toString(),
                        "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                        "status" to "CONFIRMED",
                        "rooms" to listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101")),
                    ),
                    201,
                )
            val bookingId = booked["id"].asText()
            val reservationId = booked["rooms"].single()["id"].asText()
            if (admitted) {
                call(
                    post("$BOOKING/bookings/$bookingId/rooms/$reservationId/check-in"),
                    owner,
                    mapOf("people" to reception("r101")["people"]),
                )
            }
            val folio = jdbc.queryForObject("select id from folios where booking_id=?", String::class.java, bookingId)!!
            return MixedBooking(bookingId, reservationId, receive("r102", folio))
        }

        private fun nativeSources(room: Stay) =
            jdbc.queryForList(
                "select row_to_json(t)::text as value from folio_charges t " +
                    "where accommodation_id='hotel-a' and origin_reservation_id=? order by id",
                room.id,
            )

        private fun receive(
            room: String = "r101",
            shared: String? = null,
            key: String = "receive-$room",
            token: String = owner,
            hotel: String = "hotel-a",
        ): Stay {
            val received =
                call(
                    post("/api/booking/accommodations/$hotel/reservations/walk-in").header("Idempotency-Key", key),
                    token,
                    reception(room) + listOfNotNull(shared?.let { "sharedFolioId" to it }).toMap(),
                    201,
                )
            return Stay(
                received["reservation"]["id"].asText(),
                received["folioId"].asText(),
                received["guestCredential"]["accessToken"].asText(),
            )
        }

        private fun reception(room: String): Map<String, Any?> =
            mapOf(
                "roomId" to room,
                "checkOut" to START.plus(Duration.ofDays(1)).toString(),
                "people" to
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
                    ),
            )

        private fun read(room: Stay) = call(get("$BILLING/reservations/${room.id}/folio"), owner)["folios"].single()

        /** What this stay consumed, whoever else shares its folio. */
        private fun ownTotal(room: Stay) =
            jdbc.queryForObject(
                "select coalesce(sum(amount + vat_amount),0) from folio_charges where accommodation_id='hotel-a' and origin_reservation_id=?",
                Long::class.java,
                room.id,
            )!!

        private fun paymentPath(room: Stay) = "$BILLING/folios/${room.folio}/payments?reservationId=${room.id}"

        private fun refundPath(room: Stay) = "$BILLING/folios/${room.folio}/refunds?reservationId=${room.id}"

        private fun payment(
            amount: Long,
            method: String = "CARD",
        ) = mapOf("amount" to amount, "method" to method)

        private fun refund(
            amount: Long,
            method: String = "CARD",
        ) = mapOf(
            "amount" to amount,
            "method" to method,
            "reason" to "Return excess",
        )

        private fun pay(
            room: Stay,
            amount: Long,
            key: String,
            scoped: Boolean = true,
        ) = call(
            post(if (scoped) paymentPath(room) else "$BILLING/folios/${room.folio}/payments").header("Idempotency-Key", key),
            owner,
            payment(amount),
            201,
        )

        private fun transfer(
            room: Stay,
            amount: Long,
            key: String,
        ) = call(
            post("$BILLING/folios/${room.folio}/receivable-transfers?reservationId=${room.id}").header("Idempotency-Key", key),
            owner,
            mapOf("amount" to amount, "partyName" to "Test company"),
            201,
        )

        /** Each financial scenario explicitly accepts the inspection decision before its original settlement assertion. */
        private fun reviewFor(
            room: Stay,
            changingExtras: Boolean = false,
        ): Map<String, Any> {
            val version =
                jdbc
                    .query(
                        "select review_version from reservation_checkout_intents where reservation_id=?",
                        { r, _ -> r.getLong(1) },
                        room.id,
                    ).singleOrNull()
                    ?: 0L
            if (version > 0 && !changingExtras) return emptyMap()
            return mapOf("reviewNote" to "Financial scenario inspection reviewed", "expectedReviewVersion" to version) +
                if (changingExtras) emptyMap() else mapOf("extras" to emptyList<Any>())
        }

        private fun extras(
            room: Stay,
            amount: Long?,
        ) = call(
            post("$BOOKING/reservations/${room.id}/checkout"),
            owner,
            reviewFor(room, changingExtras = true) +
                mapOf(
                    "confirmEarlyDeparture" to true,
                    "extras" to (
                        amount?.let {
                            listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to it, "vat" to "HOTEL_RATE"))
                        } ?: emptyList()
                    ),
                ),
        )

        private fun financialSnapshot() =
            listOf(
                "folios",
                "folio_reservations",
                "folio_transfers",
                "folio_charges",
                "payments",
                "cash_entries",
                "debts",
                "debt_settlements",
                "debt_refunds",
            ).associateWith { table ->
                jdbc.queryForList("select row_to_json(t)::text as value from $table t order by row_to_json(t)::text").map { it["value"] }
            }

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        private fun roomStatus(id: String) =
            jdbc.queryForObject(
                "select s.code from rooms r join room_statuses s on s.id=r.room_status_id where r.id=?",
                String::class.java,
                id,
            )

        private fun policy(
            hotel: String,
            key: String,
            value: String,
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values (?,?,?,cast(? as jsonb),now(),now())",
                "$hotel-$key",
                hotel,
                key,
                value,
            )
        }

        private fun response(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String?,
            body: Any? = null,
        ): Pair<Int, JsonNode> {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val result = mvc.perform(request.with(bookingCreationKey)).andReturn().response
            return result.status to if (result.contentAsString.isBlank()) json.createObjectNode() else json.readTree(result.contentAsString)
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            val (status, result) = response(request, token, body)
            // Do not print response snapshots: reception/login responses contain live credentials.
            assertEquals(expected, status, "Unexpected HTTP status; error code=${result.path("code").asText()}")
            return result
        }

        private fun login(
            email: String,
            type: String = "OWNER",
        ): String {
            val challenge =
                call(
                    post("/api/authentication/otp/request"),
                    null,
                    mapOf(
                        "type" to type,
                        "email" to email,
                        "password" to "correct-password-123",
                        "accommodationId" to "hotel-a".takeIf { type == "STAFF" },
                    ),
                )["challengeId"].asText()
            val token =
                call(
                    post("/api/authentication/otp/verify"),
                    null,
                    mapOf("challengeId" to challenge, "code" to mail.code(email)),
                )["accessToken"].asText()
            startFixtureDuty(mvc, json, token)
            return token
        }

        private fun <T> race(
            size: Int,
            operation: (Int) -> T,
        ): List<T> {
            val ready = CountDownLatch(size)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(size)
            return try {
                val jobs =
                    (0 until size).map { index ->
                        executor.submit<T> {
                            ready.countDown()
                            check(start.await(20, TimeUnit.SECONDS))
                            operation(index)
                        }
                    }
                assertTrue(ready.await(20, TimeUnit.SECONDS))
                start.countDown()
                jobs.map { it.get(30, TimeUnit.SECONDS) }
            } finally {
                start.countDown()
                executor.shutdownNow()
            }
        }
    }
