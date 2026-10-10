package com.diid.stayflow.booking

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.booking.application.command.FinalizePmsCheckoutCommand
import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizeDueReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizePmsCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayRevenueFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ScheduleStayoverHousekeepingUseCase
import com.diid.stayflow.booking.application.port.outbound.CheckoutInvoiceDrafts
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ProcessCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase
import com.diid.stayflow.guest.GuestFixtures
import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadReservationOccupantsUseCase
import com.diid.stayflow.guest.application.query.ReservationOccupantsQuery
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ProcessTaskDeadlinesUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.micrometer.core.instrument.MeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Booking part 2 (contract 03 §3): check-in, in-house edits, the checkout workflow and the guest checkout request. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(BookingStayPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class BookingStayPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val drafts: RecordingDrafts,
        private val processDrafts: ProcessCheckoutDraftsUseCase,
        private val expireHolds: ExpireHoldBookingsUseCase,
        private val markNoShows: MarkNoShowBookingsUseCase,
        private val housekeeping: ScheduleStayoverHousekeepingUseCase,
        private val finalizeDue: FinalizeDueReservationsUseCase,
        private val purge: PurgeGuestIdentitiesUseCase,
        private val readOccupants: ReadReservationOccupantsUseCase,
        private val pmsCheckout: FinalizePmsCheckoutUseCase,
        private val transactions: PlatformTransactionManager,
        private val createInspection: CreateCheckoutInspectionTaskUseCase,
        private val taskDeadlines: ProcessTaskDeadlinesUseCase,
        private val taskDelivery: ReadTaskNotificationDeliveryPolicyUseCase,
        private val stayRevenue: ReadStayRevenueFactsUseCase,
        private val legacyCheckout: com.diid.stayflow.booking.application.service.CheckoutFlow,
        private val bookingRepository: com.diid.stayflow.booking.domain.port.outbound.BookingRepository,
        private val meters: MeterRegistry,
    ) {
        companion object {
            private val housekeepingMedia = Files.createTempDirectory("booking-housekeeping-test-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("task.media.root") { housekeepingMedia.toString() }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 4 }) }
                registry.add("guest.identity-hash-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 5 }) }
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private val CHECK_IN = START.plus(Duration.ofHours(1))
            private val CHECK_OUT = START.plus(Duration.ofDays(1))
            private val PMS_LINE = mapOf("accountId" to "account", "bookingId" to "pms-booking", "roomStayId" to "pms-line")
            private val CLERK_PERMISSIONS =
                listOf(
                    "booking.booking.read",
                    "booking.booking.create",
                    "booking.booking.update",
                    "booking.stay.check_in",
                    "booking.stay.check_out",
                    "reservation.qr.generate",
                )
        }

        class TestClock : Clock() {
            @Volatile var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        /** Records the booking status a separate connection sees when the draft is requested: committed state only. */
        class RecordingDrafts(
            private val jdbc: JdbcTemplate,
            private val create: CreateCheckoutDraftUseCase,
            private val queue: QueueCheckoutDraftUseCase,
        ) : CheckoutInvoiceDrafts {
            val calls = CopyOnWriteArrayList<String>()

            @Volatile var fail = false

            override fun enqueue(
                accommodationId: String,
                bookingId: String,
                buyerName: String?,
            ) {
                queue.execute(CreateCheckoutDraftCommand(accommodationId, bookingId, buyerName))
            }

            override fun requestDraft(
                accommodationId: String,
                bookingId: String,
                buyerName: String?,
            ) {
                val status = jdbc.queryForObject("select status from bookings where id = ?", String::class.java, bookingId)
                calls += "$accommodationId:$bookingId:$status"
                if (fail) throw IllegalStateException("einvoice is down")
                create.execute(CreateCheckoutDraftCommand(accommodationId, bookingId, buyerName))
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun bookingStayTestClock() = TestClock()

            @Bean @Primary
            fun recordingDrafts(
                jdbc: JdbcTemplate,
                create: CreateCheckoutDraftUseCase,
                queue: QueueCheckoutDraftUseCase,
            ) = RecordingDrafts(jdbc, create, queue)
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var clerk: String
        private lateinit var viewer: String
        private val base = "/api/booking/accommodations/hotel-a"
        private var cacheControl: String? = null

        @BeforeEach fun seed() {
            Files.list(housekeepingMedia).use { paths -> paths.forEach { Files.deleteIfExists(it) } }
            clock.now = START
            drafts.calls.clear()
            drafts.fail = false
            jdbc.execute(
                "TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, reservations, requests, " +
                    "rooms, floors, room_statuses, business_policies CASCADE",
            )
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) values (?,?,?,?,true,now(),now())",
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
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?,'F1','Floor 1',now(),now())",
                    "floor-$id",
                    id,
                )
                for (status in listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$status-$id",
                        id,
                        status,
                        status,
                    )
                }
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                        "created_at,updated_at) values (?,?,'STD','Standard',1,0,2,1,now(),now())",
                    "type-$id",
                    id,
                )
                jdbc.update(
                    "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                        "price_overnight,created_at,updated_at) values (?,?,?,500000,100000,50000,300000,now(),now())",
                    "rate-$id",
                    id,
                    "type-$id",
                )
                GuestFixtures.insert(
                    jdbc,
                    "guest-$id",
                    id,
                    "G-$id",
                    "Nguyen Van $id",
                    phone = "0909999999",
                )
            }
            for ((room, status) in listOf("101" to "READY", "102" to "READY", "103" to "DIRTY", "104" to "MAINTENANCE")) {
                room("r$room", "hotel-a", room, status)
            }
            room("r201", "hotel-b", "201", "READY")
            // Standard times at 10:00 make the fixture's stays on time; early and late ones have their own tests (B34, B35).
            policy("stay.check_in_out", "{\"checkIn\":\"10:00\",\"checkOut\":\"10:00\"}")
            staff("clerk", CLERK_PERMISSIONS)
            staff("viewer", listOf("booking.booking.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            relogin()
        }

        private fun listedStage(
            id: String,
            token: String = owner,
        ): JsonNode = call(get("$base/reservations/managed"), token)["items"].single { it["id"].asText() == id }

        @Test fun `managed card stage follows live inspection charges and payment without billing permission or read side effects`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            staff("stage-reader", listOf("reservation.reservation.read"))
            val reader = login("STAFF", "stage-reader@example.test", "hotel-a")
            assertTrue(listedStage(id, reader)["checkoutStage"].isNull)
            val path = "$base/reservations/$id/checkout"
            val body = mapOf("keyReturned" to false, "confirmEarlyDeparture" to true)
            call(post("$path/inspection-requested"), owner)
            assertEquals("AWAITING_INSPECTION", listedStage(id, reader)["checkoutStage"].asText())
            completeInspection(id)
            assertEquals("IN_PROGRESS", listedStage(id, reader)["checkoutStage"].asText())
            val due = call(post(path), owner, body + noFeeReview())
            assertEquals("PAYMENT_REQUIRED", due["state"].asText())
            val pending = listedStage(id, reader)
            assertEquals("AWAITING_PAYMENT", pending["checkoutStage"].asText())
            assertTrue(pending["price"].isNull)
            assertFalse(pending.has("balance"))
            val before =
                listOf(
                    "reservation_checkout_intents",
                    "diflow_outbox",
                    "notifications",
                ).associateWith { count("select count(*) from $it") }
            listedStage(id, reader)
            before.forEach { (table, size) -> assertEquals(size, count("select count(*) from $table")) }
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments").header("Idempotency-Key", "stage-settlement"),
                owner,
                mapOf("amount" to due["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals("IN_PROGRESS", listedStage(id, reader)["checkoutStage"].asText())
            call(post(path), owner, body + ("keyReturned" to true))
            assertTrue(call(get("$base/reservations/$id/management"), reader)["checkoutStage"].isNull)
        }

        private fun nativePerson(roomId: String) = person("Nguyen Van Khach", "012345678${roomId.removePrefix("r")}")

        /** The operational counters of the metrics contract; they only grow, so a test compares before and after. */
        private fun counted(name: String) = meters.find(name).counter()?.count() ?: 0.0

        private fun nativeReservation(
            roomId: String = "r101",
            key: String = "native-$roomId",
            folioId: String? = null,
        ): JsonNode =
            call(
                post("$base/reservations/walk-in").header("Idempotency-Key", key),
                clerk,
                mapOf("roomId" to roomId, "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson(roomId))) +
                    listOfNotNull(folioId?.let { "sharedFolioId" to it }).toMap(),
                201,
            )

        @Test fun `native tape canonical booked move and extension affect only its group room and preserve original booking dates`() {
            val bookingId = booking(listOf("r101", "r102"))
            val first = row(bookingId, "r101")
            val pending = row(bookingId, "r102")
            val checkedIn = counted("stayflow.checkins")
            checkIn(bookingId, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            // One room checked in counts one stay, however many rooms the booking has.
            assertEquals(checkedIn + 1, counted("stayflow.checkins"))
            room("r105", "hotel-a", "105", "READY")
            val sibling = jdbc.queryForMap("select * from reservations where id=?", pending)
            val header = jdbc.queryForMap("select check_in_at,check_out_at from bookings where id=?", bookingId)
            clock.now = START.plusSeconds(60)
            call(post("$base/reservations/$first/move"), owner, mapOf("roomId" to "r105", "reason" to "Canonical booked room move"))
            val extendedUntil = CHECK_OUT.plus(Duration.ofDays(2))
            call(post("$base/reservations/$first/extend"), owner, mapOf("checkOut" to extendedUntil.toString()))
            val chart = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-28"), owner)
            val old = chart["rooms"].single { it["roomId"].asText() == "r101" }["segments"].single()
            val current = chart["rooms"].single { it["roomId"].asText() == "r105" }["segments"].single()
            val pendingSegment = chart["rooms"].single { it["roomId"].asText() == "r102" }["segments"].single()
            assertEquals(first, old["bookingRoomId"].asText())
            assertEquals(START.toString(), old["checkIn"].asText())
            assertEquals(clock.now.toString(), old["checkOut"].asText())
            assertEquals("CHECKED_OUT", old["roomStatus"].asText())
            assertEquals(first, current["bookingRoomId"].asText())
            assertEquals(clock.now.toString(), current["checkIn"].asText())
            assertEquals(extendedUntil.toString(), current["checkOut"].asText())
            assertEquals("CHECKED_IN", current["status"].asText())
            assertEquals("IN_HOUSE", current["roomStatus"].asText())
            assertEquals(CHECK_IN.toString(), pendingSegment["checkIn"].asText())
            assertEquals(CHECK_OUT.toString(), pendingSegment["checkOut"].asText())
            assertEquals("PENDING", pendingSegment["roomStatus"].asText())
            assertEquals(sibling, jdbc.queryForMap("select * from reservations where id=?", pending))
            assertEquals(header, jdbc.queryForMap("select check_in_at,check_out_at from bookings where id=?", bookingId))
            assertEquals(0, chart["rooms"].sumOf { it["reservationSegments"].size() })
        }

        @Test fun `native tape an admitted booked extension remains visible beyond its commercial header without an overdue booking`() {
            val bookingId = booking(listOf("r101"))
            val id = row(bookingId, "r101")
            checkIn(bookingId, id, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val until = CHECK_OUT.plus(Duration.ofDays(2))
            call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to until.toString()))
            assertTrue(clock.now.isBefore(CHECK_OUT))
            val chart = call(get("$base/tape-chart?from=2026-09-27&to=2026-09-27"), owner)
            val segment = chart["rooms"].single { it["roomId"].asText() == "r101" }["segments"].single()
            assertEquals(bookingId, segment["bookingId"].asText())
            assertEquals(id, segment["bookingRoomId"].asText())
            assertEquals(until.toString(), segment["checkOut"].asText())
            assertEquals(
                CHECK_OUT,
                jdbc.queryForObject("select check_out_at from bookings where id=?", Timestamp::class.java, bookingId)!!.toInstant(),
            )
            assertEquals(0, chart["rooms"].sumOf { it["reservationSegments"].size() })
        }

        @Test fun `native tape a migration baseline retains verified legacy room moves and never splits an unchanged room twice`() {
            room("r105", "hotel-a", "105", "READY")
            val bookingId: String
            val id: String
            // Simulate a released database whose legacy booking_history predates admission snapshot capture.
            jdbc.execute("ALTER TABLE reservations DISABLE TRIGGER reservation_stay_history_capture")
            try {
                bookingId = booking(listOf("r101"))
                id = row(bookingId, "r101")
                checkIn(bookingId, id, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
                clock.now = START.plus(Duration.ofHours(1))
                relogin()
                call(
                    post("$base/bookings/$bookingId/rooms/$id/move"),
                    owner,
                    mapOf("roomId" to "r102", "reason" to "Verified legacy room move"),
                )
            } finally {
                jdbc.execute("ALTER TABLE reservations ENABLE TRIGGER reservation_stay_history_capture")
            }
            val legacyMovedAt = clock.now
            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            jdbc.update(
                "INSERT INTO reservation_stay_history (accommodation_id,reservation_id,effective_at,source,booking_id,code," +
                    "room_id,room_type_id,starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status) " +
                    "SELECT accommodation_id,id,?,'MIGRATION_BASELINE',booking_id,code,room_id,room_type_id,starts_at," +
                    "checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status FROM reservations WHERE id=?",
                Timestamp.from(clock.now),
                id,
            )
            val atBaseline = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-26"), owner)
            val unchangedRoom = atBaseline["rooms"].single { it["roomId"].asText() == "r102" }["segments"]
            assertEquals(1, unchangedRoom.size())
            assertEquals(legacyMovedAt.toString(), unchangedRoom.single()["checkIn"].asText())
            assertEquals(CHECK_OUT.toString(), unchangedRoom.single()["checkOut"].asText())
            assertEquals("IN_HOUSE", unchangedRoom.single()["roomStatus"].asText())
            clock.now = clock.now.plusSeconds(60)
            call(post("$base/reservations/$id/move"), owner, mapOf("roomId" to "r105", "reason" to "Canonical move after upgrade"))
            // The queried day is wholly before the first snapshot; immutable legacy moves remain the evidence.
            val historic = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-25"), owner)
            val old = historic["rooms"].single { it["roomId"].asText() == "r101" }["segments"].single()
            val previous = historic["rooms"].single { it["roomId"].asText() == "r102" }["segments"].single()
            assertEquals(START.toString(), old["checkIn"].asText())
            assertEquals(legacyMovedAt.toString(), old["checkOut"].asText())
            assertEquals(legacyMovedAt.toString(), previous["checkIn"].asText())
            assertEquals(clock.now.toString(), previous["checkOut"].asText())
            assertEquals("CHECKED_OUT", previous["roomStatus"].asText())
            assertTrue(historic["rooms"].single { it["roomId"].asText() == "r105" }["segments"].isEmpty)
            assertFalse(historic["reservationHistory"]["complete"].asBoolean())
            assertEquals(0, historic["rooms"].sumOf { it["reservationSegments"].size() })
        }

        @Test fun `a night stored with empty room fields counts for the row's own room type`() {
            val id = call(post("$base/bookings/walk-in"), owner, walkIn(), 201)["id"].asText()
            jdbc.update(
                "update reservations set priced_dates = (select jsonb_agg(d || '{\"roomId\":null,\"roomTypeId\":null}') " +
                    "from jsonb_array_elements(priced_dates) d) where booking_id = ?",
                id,
            )
            val row = bookingRepository.rooms("hotel-a", listOf(id)).single()
            assertEquals(listOf(null), row.pricedDates.map { it.roomTypeId }.distinct())
            assertEquals(listOf(null), row.pricedDates.map { it.roomId }.distinct())
            assertEquals(setOf(row.roomTypeId), row.byRoomType().keys)
        }

        private fun walkIn() =
            mapOf(
                "bookerGuestId" to "guest-hotel-a",
                "checkOut" to "$CHECK_OUT",
                "ratePlan" to "DAY",
                "rooms" to listOf(mapOf("roomId" to "r101")),
            )

        @Test fun `native tape a direct walk-in paints one dedicated segment without inventing booking fields`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            val chart = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-26"), owner)
            val room = chart["rooms"].single { it["roomId"].asText() == "r101" }
            assertTrue(room["segments"].isEmpty)
            val segment = room["reservationSegments"].single()
            assertEquals(id, segment["reservationId"].asText())
            assertEquals(received["reservation"]["code"].asText(), segment["code"].asText())
            assertEquals("IN_HOUSE", segment["status"].asText())
            assertEquals("IN_HOUSE", segment["roomStatus"].asText())
            assertEquals("Nguyen Van Khach", segment["guestName"].asText())
            assertEquals("OCCUPANT", segment["guestNameSource"].asText())
            assertEquals(START.toString(), segment["checkIn"].asText())
            assertEquals(CHECK_OUT.toString(), segment["checkOut"].asText())
            assertFalse(segment["overdue"].asBoolean())
            assertTrue(segment["historyComplete"].isBoolean)
            assertFalse(segment.has("bookingId"))
            assertFalse(segment.has("bookingRoomId"))
            assertEquals(1, chart["rooms"].sumOf { it["reservationSegments"].size() })
            assertTrue(chart["unassigned"].isEmpty)
            assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native tape room moves draw actual old and new room windows once and extension keeps the move boundary`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            clock.now = START.plusSeconds(60)
            call(post("$base/reservations/$id/move"), owner, mapOf("roomId" to "r102", "reason" to "Calendar room history"))
            val extendedUntil = CHECK_OUT.plus(Duration.ofDays(1))
            call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to extendedUntil.toString()))
            val chart = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-27"), owner)
            val oldRoom = chart["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            val newRoom = chart["rooms"].single { it["roomId"].asText() == "r102" }["reservationSegments"].single()
            assertEquals(id, oldRoom["reservationId"].asText())
            assertEquals(id, newRoom["reservationId"].asText())
            assertEquals(START.toString(), oldRoom["checkIn"].asText())
            assertEquals(clock.now.toString(), oldRoom["checkOut"].asText())
            assertEquals("CHECKED_OUT", oldRoom["roomStatus"].asText())
            assertEquals(clock.now.toString(), newRoom["checkIn"].asText())
            assertEquals(extendedUntil.toString(), newRoom["checkOut"].asText())
            assertEquals("IN_HOUSE", newRoom["roomStatus"].asText())
            assertEquals(2, chart["rooms"].sumOf { it["reservationSegments"].size() })
            assertEquals(0, chart["rooms"].sumOf { it["segments"].size() })
        }

        @Test fun `native tape an overdue occupied stay remains visible after its accepted deadline without moving the deadline`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            clock.now = CHECK_OUT.plus(Duration.ofDays(1)).plusSeconds(1)
            relogin()
            val chart = call(get("$base/tape-chart?from=2026-09-27&to=2026-09-27"), owner)
            val segment = chart["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            assertEquals(id, segment["reservationId"].asText())
            assertEquals(CHECK_OUT.toString(), segment["checkOut"].asText())
            assertTrue(segment["overdue"].asBoolean())
            assertEquals("IN_HOUSE", segment["roomStatus"].asText())
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals(
                CHECK_OUT,
                jdbc.queryForObject("select expires_at from reservations where id=?", Timestamp::class.java, id)!!.toInstant(),
            )
        }

        @Test fun `native tape checkout ends the historical room window and does not occupy a later calendar day`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            clock.now = START.plus(Duration.ofHours(1))
            relogin()
            val due = call(post("$base/reservations/$id/checkout"), owner, noFeeReview() + ("confirmEarlyDeparture" to true))
            assertEquals("PAYMENT_REQUIRED", due["state"].asText())
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments").header("Idempotency-Key", "native-tape-settlement"),
                owner,
                mapOf("amount" to due["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals(
                "CHECKED_OUT",
                call(
                    post("$base/reservations/$id/checkout"),
                    owner,
                    mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )["state"].asText(),
            )
            val history = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-25"), owner)
            val segment = history["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            assertEquals(START.toString(), segment["checkIn"].asText())
            assertEquals(clock.now.toString(), segment["checkOut"].asText())
            assertEquals("CHECKED_OUT", segment["status"].asText())
            assertEquals("CHECKED_OUT", segment["roomStatus"].asText())
            assertFalse(segment["overdue"].asBoolean())
            val later = call(get("$base/tape-chart?from=2026-09-26&to=2026-09-26"), owner)
            assertEquals(0, later["rooms"].sumOf { it["reservationSegments"].size() })
            assertEquals("DIRTY", roomStatus("r101"))
        }

        @Test fun `a native stay left on past its check-out pays each night slept and shows them in the checkout preview`() {
            surchargePolicy(autoApply = true)
            val checkedIn = counted("stayflow.checkins")
            val checkedOut = counted("stayflow.checkouts")
            val received = nativeReservation()
            assertEquals(checkedIn + 1, counted("stayflow.checkins"))
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            // Due 2026-09-26 10:00; left 2026-09-28 13:00: nights of the 26th and 27th, then three hours.
            clock.now = CHECK_OUT.plus(Duration.ofDays(2)).plus(Duration.ofHours(3))
            relogin()
            // The desk starts the checkout (nothing to inspect); the preview then shows what the fee step will charge.
            assertTrue(call(get("$base/reservations/$id/checkout/preview"), owner)["overdue"].isNull)
            call(post("$base/reservations/$id/checkout"), owner, emptyMap<String, Any>())
            val preview = call(get("$base/reservations/$id/checkout/preview"), owner)
            assertEquals("REVIEW_REQUIRED", preview["state"].asText())
            val overdue = preview["overdue"]
            assertEquals("$CHECK_OUT", overdue["scheduledCheckOut"].asText())
            assertEquals(listOf("2026-09-26", "2026-09-27"), overdue["nights"].map { it["date"].asText() })
            assertEquals(listOf(500_000L, 500_000L), overdue["nights"].map { it["amount"].asLong() })
            assertEquals(180, overdue["lateMinutes"].asInt())
            assertEquals(300_000, overdue["lateAmount"].asLong())
            assertEquals("${clock.now}", overdue["departureAt"].asText())
            // No extension, no early-departure confirmation: the fee step is the confirmation.
            assertTrue(preview["policyCode"].isNull)
            val due = call(post("$base/reservations/$id/checkout"), owner, noFeeReview())
            assertEquals("PAYMENT_REQUIRED", due["state"].asText())
            assertEquals(500_000L + 1_000_000L + 300_000L, due["balance"].asLong())
            assertEquals(
                "2026-09-25:500000,2026-09-26:500000,2026-09-27:500000",
                jdbc.queryForObject(
                    "select string_agg(d->>'date' || ':' || (d->>'amount'), ',') from reservations, jsonb_array_elements(priced_dates) d where id = ?",
                    String::class.java,
                    id,
                ),
            )
            // A repeat finds the nights priced and charges nothing twice.
            assertEquals(due["balance"], call(post("$base/reservations/$id/checkout"), owner, noFeeReview(1))["balance"])
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments").header("Idempotency-Key", "native-overdue-settlement"),
                owner,
                mapOf("amount" to due["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals(
                "CHECKED_OUT",
                call(post("$base/reservations/$id/checkout"), owner, mapOf("keyReturned" to true))["state"].asText(),
            )
            // The stay is counted once when its checkout commits, not by the steps before it.
            assertEquals(checkedOut + 1, counted("stayflow.checkouts"))
        }

        @Test fun `native tape occupancy is anonymous without stay read and names need their independent identity permission`() {
            nativeReservation()
            val path = "$base/tape-chart?from=2026-09-25&to=2026-09-26"
            val anonymous = call(get(path), viewer)["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            assertTrue(anonymous["reservationId"].isNull)
            assertTrue(anonymous["code"].isNull)
            assertTrue(anonymous["guestName"].isNull)
            assertEquals("NONE", anonymous["guestNameSource"].asText())
            assertFalse(anonymous.toString().contains("Nguyen Van Khach"))
            staff("calendar-stay-reader", listOf("booking.booking.read", "reservation.reservation.read"))
            staff("calendar-name-reader", listOf("booking.booking.read", "guest.identity.read"))
            staff("stay-only-reader", listOf("reservation.reservation.read"))
            val stayReader = login("STAFF", "calendar-stay-reader@example.test", "hotel-a")
            val namesWithoutStay = login("STAFF", "calendar-name-reader@example.test", "hotel-a")
            val stayOnly = login("STAFF", "stay-only-reader@example.test", "hotel-a")
            val linked = call(get(path), stayReader)["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            assertFalse(linked["reservationId"].isNull)
            assertFalse(linked["code"].isNull)
            assertTrue(linked["guestName"].isNull)
            val identityOnly =
                call(
                    get(path),
                    namesWithoutStay,
                )["rooms"].single { it["roomId"].asText() == "r101" }["reservationSegments"].single()
            assertTrue(identityOnly["reservationId"].isNull)
            assertTrue(identityOnly["guestName"].isNull)
            call(get(path), stayOnly, expected = 403)
            call(get(path), otherOwner, expected = 404)
            val foreign = call(get("/api/booking/accommodations/hotel-b/tape-chart?from=2026-09-25&to=2026-09-26"), otherOwner)
            assertEquals(0, foreign["rooms"].sumOf { it["reservationSegments"].size() })
        }

        @Test fun `native tape additive occupancy leaves existing booked segments and their identities unchanged`() {
            val bookingId = booking(listOf("r101"))
            val path = "$base/tape-chart?from=2026-09-25&to=2026-09-26"
            val before = call(get(path), owner)
            nativeReservation("r102")
            val after = call(get(path), owner)
            assertEquals(before["rooms"].map { it["segments"] }, after["rooms"].map { it["segments"] })
            val booked = after["rooms"].single { it["roomId"].asText() == "r101" }["segments"].single()
            assertEquals(bookingId, booked["bookingId"].asText())
            assertEquals("CONFIRMED", booked["status"].asText())
            assertEquals(1, after["rooms"].sumOf { it["reservationSegments"].size() })
            assertEquals(before["unassigned"], after["unassigned"])
            assertEquals(1, count("select count(*) from bookings"))
        }

        @Test fun `native reception availability accepts check-in permission and preserves safe room verdicts and time bounds`() {
            booking(listOf("r101"))
            staff("reception-only", listOf("booking.stay.check_in"))
            staff("no-availability", listOf("reservation.reservation.read"))
            val reception = login("STAFF", "reception-only@example.test", "hotel-a")
            val denied = login("STAFF", "no-availability@example.test", "hotel-a")
            val bookingsBefore = jdbc.queryForList("select * from bookings order by id")
            val staysBefore = jdbc.queryForList("select * from reservations order by id")
            val chargesBefore = jdbc.queryForList("select * from folio_charges order by id")
            val path = "$base/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"
            val available = call(get(path), reception)
            assertEquals(call(get(path), viewer), available)
            val rooms = available["items"].associateBy { it["roomId"].asText() }
            assertFalse(rooms.getValue("r101")["available"].asBoolean())
            assertEquals(listOf("BOOKED"), rooms.getValue("r101")["reasons"].map { it.asText() })
            assertTrue(rooms.getValue("r102")["available"].asBoolean())
            assertEquals("READY", rooms.getValue("r102")["statusCode"].asText())
            assertEquals("DIRTY", rooms.getValue("r103")["statusCode"].asText())
            assertFalse(rooms.getValue("r104")["available"].asBoolean())
            assertEquals(listOf("MAINTENANCE"), rooms.getValue("r104")["reasons"].map { it.asText() })
            val safeFields = setOf("roomId", "roomCode", "roomTypeId", "statusCode", "available", "reasons", "businessStates")
            available["items"].forEach { assertEquals(safeFields, it.fieldNames().asSequence().toSet()) }
            val touching = call(get("$base/availability?checkIn=$CHECK_OUT&checkOut=${CHECK_OUT.plus(Duration.ofDays(1))}"), reception)
            assertTrue(touching["items"].single { it["roomId"].asText() == "r101" }["available"].asBoolean())
            call(get(path), denied, expected = 403)
            call(get("/api/booking/accommodations/hotel-b/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"), reception, expected = 404)
            call(get("/api/booking/accommodations/hotel-ext/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"), owner)
            assertEquals(bookingsBefore, jdbc.queryForList("select * from bookings order by id"))
            assertEquals(staysBefore, jdbc.queryForList("select * from reservations order by id"))
            assertEquals(chargesBefore, jdbc.queryForList("select * from folio_charges order by id"))
            jdbc.update(
                "update staff_work_shifts set ended_at=? where staff_id='reception-only' and ended_at is null",
                Timestamp.from(clock.now),
            )
            assertEquals("WORK_SHIFT_REQUIRED", call(get(path), reception, expected = 403)["code"].asText())
            jdbc.update("update staff_work_shifts set ended_at=? where staff_id='viewer' and ended_at is null", Timestamp.from(clock.now))
            assertEquals(available, call(get(path), viewer))
        }

        @Test fun `native operational context authorizes independent reception and stay reads without property access or writes`() {
            jdbc.update("update accommodations set time_zone='Pacific/Auckland' where id='hotel-a'")
            jdbc.update("update accommodations set time_zone='Europe/Paris' where id='hotel-ext'")
            val grants =
                listOf(
                    "context-booking" to "booking.booking.read",
                    "context-stay" to "reservation.reservation.read",
                    "context-arrival" to "booking.stay.check_in",
                    "context-departure" to "booking.stay.check_out",
                )
            val tokens =
                grants.associate { (id, permission) ->
                    staff(id, listOf(permission))
                    id to login("STAFF", "$id@example.test", "hotel-a")
                }
            staff("context-denied", emptyList())
            val denied = login("STAFF", "context-denied@example.test", "hotel-a")
            val tables = listOf("accommodations", "reservations", "folios", "folio_charges", "bookings")

            fun snapshot() = tables.associateWith { jdbc.queryForList("select * from $it order by id") }
            val before = snapshot()
            val path = "$base/reservations/context"
            tokens.values.forEach { token ->
                val context = call(get(path), token)
                assertEquals(
                    setOf("nativePms", "timeZone", "arrivalRoomStatuses", "arrivalRatePlans"),
                    context.fieldNames().asSequence().toSet(),
                )
                assertTrue(context["nativePms"].asBoolean())
                assertEquals(listOf("READY"), context["arrivalRoomStatuses"].map { it.asText() })
                assertEquals(listOf("HOUR", "DAY", "OVERNIGHT"), context["arrivalRatePlans"].map { it.asText() })
                assertEquals("Pacific/Auckland", context["timeZone"].asText())
                assertTrue(cacheControl?.contains("no-store") == true)
                call(get("/api/property/accommodations/hotel-a"), token, expected = 403)
            }
            val empty = call(get("$base/reservations/managed"), tokens.getValue("context-stay"))
            assertTrue(empty["items"].isEmpty)
            assertTrue(empty["nativePms"].asBoolean())
            assertEquals("Pacific/Auckland", empty["timeZone"].asText())
            val external = call(get("/api/booking/accommodations/hotel-ext/reservations/context"), owner)
            assertFalse(external["nativePms"].asBoolean())
            assertEquals("Europe/Paris", external["timeZone"].asText())
            assertEquals(listOf("READY", "OCCUPIED"), external["arrivalRoomStatuses"].map { it.asText() })
            call(get(path), denied, expected = 403)
            call(get("/api/booking/accommodations/hotel-b/reservations/context"), tokens.getValue("context-arrival"), expected = 404)
            call(get("/api/booking/accommodations/missing/reservations/context"), tokens.getValue("context-stay"), expected = 404)
            assertEquals(before, snapshot())
            for (id in listOf("context-arrival", "context-departure")) {
                jdbc.update("update staff_work_shifts set ended_at=? where staff_id=? and ended_at is null", Timestamp.from(clock.now), id)
                assertEquals("WORK_SHIFT_REQUIRED", call(get(path), tokens.getValue(id), expected = 403)["code"].asText())
            }
            for (id in listOf("context-booking", "context-stay")) {
                jdbc.update("update staff_work_shifts set ended_at=? where staff_id=? and ended_at is null", Timestamp.from(clock.now), id)
                assertTrue(call(get(path), tokens.getValue(id))["nativePms"].asBoolean())
            }
        }

        @Test fun `native management timezone is authoritative without property read and preserves independent identity and money gates`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            jdbc.update("update accommodations set time_zone='Pacific/Auckland' where id='hotel-a'")
            staff("zone-reader", listOf("reservation.reservation.read"))
            staff("zone-names", listOf("reservation.reservation.read", "guest.identity.read"))
            staff("zone-money", listOf("reservation.reservation.read", "billing.folio.read"))
            val reader = login("STAFF", "zone-reader@example.test", "hotel-a")
            val names = login("STAFF", "zone-names@example.test", "hotel-a")
            val money = login("STAFF", "zone-money@example.test", "hotel-a")
            val stayBefore = jdbc.queryForMap("select * from reservations where id=?", id)
            val historyBefore = jdbc.queryForList("select * from reservation_stay_history where reservation_id=? order by history_id", id)
            val chargesBefore = jdbc.queryForList("select * from folio_charges order by id")
            val membershipsBefore = jdbc.queryForList("select * from folio_reservations order by reservation_id")

            call(get("/api/property/accommodations/hotel-a"), reader, expected = 403)
            val detail = call(get("$base/reservations/$id/management"), reader)
            assertEquals("Pacific/Auckland", detail["timeZone"].asText())
            assertTrue(detail["nativePms"].asBoolean())
            assertTrue(detail["price"].isNull)
            assertTrue(detail["occupants"].single()["fullName"].isNull)
            val listed = call(get("$base/reservations/managed"), reader)
            assertEquals("Pacific/Auckland", listed["timeZone"].asText())
            assertTrue(listed["nativePms"].asBoolean())
            assertTrue(listed["items"].single()["nativePms"].asBoolean())
            assertEquals("Pacific/Auckland", listed["items"].single()["timeZone"].asText())
            assertTrue(listed["items"].single()["price"].isNull)
            assertTrue(listed["items"].single()["occupants"].single()["fullName"].isNull)
            val empty = call(get("$base/reservations/managed?inHouse=false"), reader)
            assertTrue(empty["items"].isEmpty)
            assertEquals("Pacific/Auckland", empty["timeZone"].asText())
            assertTrue(empty["nativePms"].asBoolean())
            val named = call(get("$base/reservations/$id/management"), names)
            assertEquals("Pacific/Auckland", named["timeZone"].asText())
            assertEquals("Nguyen Van Khach", named["occupants"].single()["fullName"].asText())
            assertTrue(named["price"].isNull)
            val priced = call(get("$base/reservations/$id/management"), money)
            assertEquals("Pacific/Auckland", priced["timeZone"].asText())
            assertEquals(500_000L, priced["price"]["roomTotal"].asLong())
            assertTrue(priced["occupants"].single()["fullName"].isNull)
            assertEquals(stayBefore, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(
                historyBefore,
                jdbc.queryForList("select * from reservation_stay_history where reservation_id=? order by history_id", id),
            )
            assertEquals(chargesBefore, jdbc.queryForList("select * from folio_charges order by id"))
            assertEquals(membershipsBefore, jdbc.queryForList("select * from folio_reservations order by reservation_id"))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native edge management reads keep identity and money permissions separate and never open accounts`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            staff("stay-reader", listOf("reservation.reservation.read"))
            staff("stay-names", listOf("reservation.reservation.read", "guest.identity.read"))
            val reader = login("STAFF", "stay-reader@example.test", "hotel-a")
            val named = login("STAFF", "stay-names@example.test", "hotel-a")
            val stayBefore = jdbc.queryForMap("select * from reservations where id=?", id)
            val chargesBefore = jdbc.queryForList("select * from folio_charges order by id")
            val membershipsBefore = jdbc.queryForList("select * from folio_reservations order by reservation_id")

            val limited = call(get("$base/reservations/$id/management"), reader)
            assertNull(limited["bookingId"].textValue())
            assertTrue(limited["price"].isNull)
            assertEquals(1, limited["occupants"].size())
            assertTrue(limited["occupants"][0]["fullName"].isNull)
            assertFalse(limited.toString().contains("roomTotal"))
            assertFalse(limited.toString().contains("012345678101"))
            val names = call(get("$base/reservations/$id/management"), named)
            assertEquals("Nguyen Van Khach", names["occupants"][0]["fullName"].asText())
            assertTrue(names["price"].isNull)
            val full = call(get("$base/reservations/$id/management"), owner)
            assertEquals(500_000L, full["price"]["roomTotal"].asLong())
            call(get("$base/reservations/managed"), reader)
            assertEquals(stayBefore, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(chargesBefore, jdbc.queryForList("select * from folio_charges order by id"))
            assertEquals(membershipsBefore, jdbc.queryForList("select * from folio_reservations order by reservation_id"))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native edge management pages are bounded disjoint and tenant scoped`() {
            nativeReservation()
            nativeReservation("r102")
            val first = call(get("$base/reservations/managed?limit=1&offset=0"), owner)
            val second = call(get("$base/reservations/managed?limit=1&offset=1"), owner)
            assertEquals(1, first["items"].size())
            assertEquals(1, second["items"].size())
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(second["hasNext"].asBoolean())
            assertNotEquals(first["items"][0]["id"], second["items"][0]["id"])
            assertTrue(call(get("$base/reservations/managed?offset=2"), owner)["items"].isEmpty)
            call(get("$base/reservations/managed?offset=-1"), owner, expected = 400)
            call(get("$base/reservations/managed?limit=0"), owner, expected = 400)
            call(get("$base/reservations/managed?limit=501"), owner, expected = 400)
            call(get("$base/reservations/managed"), viewer, expected = 403)
            val foreignId = first["items"][0]["id"].asText()
            call(get("/api/booking/accommodations/hotel-b/reservations/$foreignId/management"), otherOwner, expected = 404)
            assertTrue(call(get("/api/booking/accommodations/hotel-b/reservations/managed"), otherOwner)["items"].isEmpty)
        }

        @Test fun `native edge pending checkout feed is ordered paginated tenant scoped and preserves rack rows with current stages`() {
            val first = nativeReservation()
            val second = nativeReservation("r102")
            val received = listOf(first, second).associateBy { it["reservation"]["id"].asText() }
            val rack = call(get("$base/reservations/managed"), owner)
            val rackIds = rack["items"].map { it["id"].asText() }
            assertTrue(call(get("$base/reservations/managed?checkoutPending=true"), owner)["items"].isEmpty)
            val oldest = rackIds.last()
            val newest = rackIds.first()
            call(post("/api/booking/guest/checkout-request"), received.getValue(oldest)["guestCredential"]["accessToken"].asText())
            clock.now = START.plusSeconds(1)
            call(post("/api/booking/guest/checkout-request"), received.getValue(newest)["guestCredential"]["accessToken"].asText())
            val path = "$base/reservations/managed?checkoutPending=true&limit=1"
            val pageOne = call(get(path), owner)
            val pageTwo = call(get("$path&offset=1"), owner)
            assertEquals(listOf(oldest), pageOne["items"].map { it["id"].asText() })
            assertEquals(listOf(newest), pageTwo["items"].map { it["id"].asText() })
            assertTrue(pageOne["hasNext"].asBoolean())
            assertFalse(pageTwo["hasNext"].asBoolean())
            assertTrue(call(get("$path&offset=2"), owner)["items"].isEmpty)
            assertEquals(rackIds, call(get("$base/reservations/managed"), owner)["items"].map { it["id"].asText() })

            fun rackWith(stage: String): JsonNode {
                val expectedRack = json.readValue(rack.toString(), ObjectNode::class.java)
                val expectedRows = json.createArrayNode()
                rack["items"].forEach { item ->
                    expectedRows.add(json.readValue(item.toString(), ObjectNode::class.java).put("checkoutStage", stage))
                }
                expectedRack.set<JsonNode>("items", expectedRows)
                return expectedRack
            }
            // A request opens the checkout undecided about the inspection; reception then sends each room to it.
            assertEquals(rackWith("IN_PROGRESS"), call(get("$base/reservations/managed?checkoutPending=false"), owner))
            rackIds.forEach { call(post("$base/reservations/$it/checkout/inspection-requested"), owner) }
            assertEquals(rackWith("AWAITING_INSPECTION"), call(get("$base/reservations/managed?checkoutPending=false"), owner))
            assertTrue(
                call(get("/api/booking/accommodations/hotel-b/reservations/managed?checkoutPending=true"), otherOwner)["items"].isEmpty,
            )
            call(get("$base/reservations/managed?checkoutPending=true"), viewer, expected = 403)
            call(get("$path&offset=-1"), owner, expected = 400)
            call(get("$base/reservations/managed?checkoutPending=true&limit=501"), owner, expected = 400)
        }

        @Test fun `native edge pending checkout feed removes cancelled and completed attempts without hiding the remaining stay`() {
            val first = nativeReservation()
            val second = nativeReservation("r102")
            val firstId = first["reservation"]["id"].asText()
            val secondId = second["reservation"]["id"].asText()
            for (received in listOf(first, second)) {
                call(post("/api/booking/guest/checkout-request"), received["guestCredential"]["accessToken"].asText())
            }
            val feed = "$base/reservations/managed?checkoutPending=true"
            assertEquals(setOf(firstId, secondId), call(get(feed), owner)["items"].map { it["id"].asText() }.toSet())
            call(post("$base/reservations/$firstId/checkout/cancel"), owner, expected = 204)
            assertEquals(listOf(secondId), call(get(feed), owner)["items"].map { it["id"].asText() })
            val checkout = "$base/reservations/$secondId/checkout"
            val pending = call(post(checkout), owner, noFeeReview() + ("keyReturned" to true))
            assertEquals("PAYMENT_REQUIRED", pending["state"].asText())
            val folioId = second["folioId"].asText()
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folioId/payments").header("Idempotency-Key", "pending-feed-payment"),
                owner,
                mapOf("amount" to pending["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals("CHECKED_OUT", call(post(checkout), owner, mapOf("keyReturned" to true))["state"].asText())
            assertTrue(call(get(feed), owner)["items"].isEmpty)
            assertTrue(call(get("$feed&inHouse=false"), owner)["items"].isEmpty)
            assertEquals(listOf(firstId), call(get("$base/reservations/managed"), owner)["items"].map { it["id"].asText() })
            assertEquals(listOf(secondId), call(get("$base/reservations/managed?inHouse=false"), owner)["items"].map { it["id"].asText() })
        }

        @Test fun `native edge pending checkout feed keeps legacy booking requests in their existing queue only`() {
            val bookingId = booking(listOf("r101"))
            val booked = checkIn(bookingId, room(bookingId), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            call(post("/api/booking/guest/checkout-request"), booked["guestCredential"]["accessToken"].asText())
            val native = nativeReservation("r102")
            val reservationId = native["reservation"]["id"].asText()
            call(post("/api/booking/guest/checkout-request"), native["guestCredential"]["accessToken"].asText())
            assertEquals(
                listOf(reservationId),
                call(get("$base/reservations/managed?checkoutPending=true"), owner)["items"].map { it["id"].asText() },
            )
            assertEquals(listOf(bookingId), call(get("$base/bookings?checkoutPending=true"), owner)["items"].map { it["id"].asText() })
            assertEquals(1, count("select count(*) from reservation_checkout_intents"))
            assertEquals(1, count("select count(*) from booking_checkouts"))
        }

        @Test fun `native edge extending preserves sold nights and prices only new nights without duplicate charges`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            val oldCharge = jdbc.queryForObject("select id from folio_charges where folio_id=? and type='ROOM'", String::class.java, folio)
            jdbc.update(
                "insert into seasonal_price_rules(id,accommodation_id,name,room_type_id,from_date,to_date,delta_pct,is_active," +
                    "created_at,updated_at) values ('native-festival','hotel-a','Festival',null,'2026-09-25','2026-09-26',50,true,now(),now())",
            )
            val newOut = CHECK_OUT.plus(Duration.ofDays(1))
            val extended = call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to newOut.toString()))
            assertEquals(newOut.toString(), extended["checkOut"].asText())
            assertEquals(listOf(500_000L, 750_000L), extended["price"]["nights"].map { it["amount"].asLong() })
            assertEquals(1_250_000L, extended["price"]["roomTotal"].asLong())
            assertEquals(extended, call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to newOut.toString())))
            assertEquals(1, count("select count(*) from folio_charges where folio_id='$folio' and type='ROOM'"))
            assertEquals(
                oldCharge,
                jdbc.queryForObject("select id from folio_charges where folio_id=? and type='ROOM'", String::class.java, folio),
            )
            assertEquals(1_250_000L, jdbc.queryForObject("select amount from folio_charges where id=?", Long::class.java, oldCharge))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native edge extension of one booked room leaves its sibling and original booking dates unchanged`() {
            val bookingId = booking(listOf("r101", "r102"))
            val first = row(bookingId, "r101")
            val second = row(bookingId, "r102")
            checkIn(bookingId, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val siblingBefore = jdbc.queryForMap("select * from reservations where id=?", second)
            val bookingBefore = jdbc.queryForMap("select check_in_at,check_out_at from bookings where id=?", bookingId)
            val response =
                call(
                    post("$base/reservations/$first/extend"),
                    owner,
                    mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                )
            assertEquals(1_000_000L, response["price"]["roomTotal"].asLong())
            assertEquals(siblingBefore, jdbc.queryForMap("select * from reservations where id=?", second))
            assertEquals(bookingBefore, jdbc.queryForMap("select check_in_at,check_out_at from bookings where id=?", bookingId))
            assertEquals(
                1_500_000L,
                jdbc.queryForObject(
                    "select sum(c.amount) from folio_charges c join folios f on f.id=c.folio_id where f.booking_id=?",
                    Long::class.java,
                    bookingId,
                ),
            )
            assertEquals(2, count("select count(*) from folio_reservations where money_kind='STAY'"))
        }

        @Test fun `native edge extending one shared group stay never changes the other stay or duplicates its account`() {
            val first = nativeReservation()
            val folio = first["folioId"].asText()
            val second = nativeReservation("r102", folioId = folio)
            val firstId = first["reservation"]["id"].asText()
            val secondId = second["reservation"]["id"].asText()
            val secondBefore = jdbc.queryForMap("select * from reservations where id=?", secondId)
            call(
                post("$base/reservations/$firstId/extend"),
                owner,
                mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
            )
            assertEquals(secondBefore, jdbc.queryForMap("select * from reservations where id=?", secondId))
            assertEquals(1, count("select count(*) from folios"))
            assertEquals(2, count("select count(*) from folio_reservations where folio_id='$folio' and money_kind='STAY'"))
            assertEquals(1_500_000L, jdbc.queryForObject("select sum(amount) from folio_charges where folio_id=?", Long::class.java, folio))
        }

        @Test fun `native edge extension refuses an assigned future booking and rolls back pricing and occupancy`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            booking(listOf("r101"), checkIn = CHECK_OUT, checkOut = CHECK_OUT.plus(Duration.ofDays(2)))
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            val charges = jdbc.queryForList("select * from folio_charges order by id")
            call(
                post("$base/reservations/$id/extend"),
                owner,
                mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                409,
            )
            assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(charges, jdbc.queryForList("select * from folio_charges order by id"))
            assertEquals("OCCUPIED", roomStatus("r101"))
        }

        @Test fun `native edge extension respects unassigned room type capacity even when its physical room is free`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val pending = body(List(3) { mapOf("roomTypeId" to "type-hotel-a") }, CHECK_OUT, CHECK_OUT.plus(Duration.ofDays(2)))
            call(post("$base/bookings"), clerk, pending, 201)
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            val rejected =
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                    409,
                )
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", rejected["code"].asText())
            assertEquals("type-hotel-a", rejected["params"]["roomTypeId"].asText())
            assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(3, count("select count(*) from reservations where status='PENDING' and room_id is null"))
        }

        @Test fun `native edge canonical management cannot bypass an active legacy checkout`() {
            val bookingId = booking(listOf("r101"))
            val id = row(bookingId, "r101")
            checkIn(bookingId, id, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            step(bookingId, "initiate")
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            assertEquals(
                "RESERVATION_BOOKING_CHECKOUT_STARTED",
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                    409,
                )["code"].asText(),
            )
            assertEquals(
                "RESERVATION_BOOKING_CHECKOUT_STARTED",
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r102", "reason" to "Not during legacy checkout"),
                    409,
                )["code"].asText(),
            )
            assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals("READY", roomStatus("r102"))
        }

        @Test fun `native edge moving with rerating preserves consumed nightly revenue and prices future nights in the new type`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('native-deluxe','hotel-a','NDLX','Native Deluxe',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values ('native-deluxe-rate','hotel-a','native-deluxe',800000,100000,50000,300000,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','native-deluxe','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "native-rerate"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to CHECK_OUT.plus(Duration.ofDays(2)).toString(),
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            clock.now = CHECK_OUT
            relogin()
            val moved =
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r105", "reason" to "Paid upgrade", "rerate" to true),
                )
            assertEquals(2_100_000L, moved["price"]["roomTotal"].asLong())
            val nights = moved["price"]["nights"]
            assertEquals(listOf(500_000L, 800_000L, 800_000L), nights.map { it["amount"].asLong() })
            assertEquals("r101", nights[0]["roomId"].asText())
            assertEquals("type-hotel-a", nights[0]["roomTypeId"].asText())
            assertEquals("native-deluxe", moved["roomTypeId"].asText())
            assertEquals(2_100_000L, jdbc.queryForObject("select sum(amount) from folio_charges where folio_id=?", Long::class.java, folio))
            assertEquals(1, count("select count(*) from folio_charges where folio_id='$folio' and type='ROOM'"))
            assertEquals("DIRTY", roomStatus("r101"))
            assertEquals("OCCUPIED", roomStatus("r105"))
        }

        @Test fun `native edge room move preserves identity credentials account and records cleaning exactly once`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            val guest = received["guestCredential"]["accessToken"].asText()
            val peopleBefore = jdbc.queryForList("select * from guest_common where reservation_id=? order by id", id)
            val pricesBefore = jdbc.queryForList("select id,amount,vat_amount from folio_charges where folio_id=?", folio)
            val code = received["reservation"]["code"].asText()
            val moved =
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf(
                        "roomId" to "r102",
                        "reason" to "Guest requests a quieter room",
                    ),
                )
            assertEquals(id, moved["id"].asText())
            assertEquals(code, moved["code"].asText())
            assertEquals("r102", moved["roomId"].asText())
            assertEquals("DIRTY", roomStatus("r101"))
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals(peopleBefore, jdbc.queryForList("select * from guest_common where reservation_id=? order by id", id))
            assertEquals(pricesBefore, jdbc.queryForList("select id,amount,vat_amount from folio_charges where folio_id=?", folio))
            assertEquals(
                folio,
                jdbc.queryForObject(
                    "select folio_id from folio_reservations where reservation_id=? and money_kind='STAY'",
                    String::class.java,
                    id,
                ),
            )
            call(get("/api/booking/guest/checkout-request"), guest, expected = 204)
            val cleaning = count("select count(*) from requests where room_id='r101' and origin='checkout_finalized'")
            assertEquals(1, cleaning)
            call(post("$base/reservations/$id/move"), owner, mapOf("roomId" to "r102", "reason" to "Retry after a lost response"))
            assertEquals(cleaning, count("select count(*) from requests where room_id='r101' and origin='checkout_finalized'"))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native edge overdue stay must extend before moving and keeps its credential afterwards`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            clock.now = CHECK_OUT.plusSeconds(1)
            relogin()
            assertTrue(call(get("$base/reservations/$id/management"), owner)["overdue"].asBoolean())
            assertEquals(
                "BOOKING_EXTENSION_REQUIRED",
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r102", "reason" to "Move after extending"),
                    409,
                )["code"].asText(),
            )
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals("READY", roomStatus("r102"))
            call(
                post("$base/reservations/$id/extend"),
                owner,
                mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
            )
            assertFalse(call(get("$base/reservations/$id/management"), owner)["overdue"].asBoolean())
            assertEquals(
                "r102",
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r102", "reason" to "Move after extending"),
                )["roomId"].asText(),
            )
            assertEquals(1, count("select count(*) from folio_reservations where reservation_id='$id' and money_kind='STAY'"))
        }

        @Test fun `native edge checkout intent blocks extend and move without changing money or rooms`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            call(post("/api/booking/guest/checkout-request"), received["guestCredential"]["accessToken"].asText())
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            val charges = jdbc.queryForList("select * from folio_charges order by id")
            assertEquals(
                "RESERVATION_CHECKOUT_STARTED",
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                    409,
                )["code"].asText(),
            )
            assertEquals(
                "RESERVATION_CHECKOUT_STARTED",
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r102", "reason" to "Not during checkout"),
                    409,
                )["code"].asText(),
            )
            assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
            assertEquals(charges, jdbc.queryForList("select * from folio_charges order by id"))
            assertEquals("READY", roomStatus("r102"))
        }

        @Test fun `native edge management rejects foreign tenants missing grants unknown fields and shortening`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val next = mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString())
            call(post("$base/reservations/$id/extend"), clerk, next, 403)
            call(post("/api/booking/accommodations/hotel-b/reservations/$id/extend"), otherOwner, next, 404)
            call(post("$base/reservations/$id/extend"), owner, next + ("unknown" to true), 400)
            call(post("$base/reservations/$id/move"), owner, mapOf("roomId" to "r102", "reason" to "x", "unknown" to true), 400)
            val shortened =
                call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to CHECK_OUT.minusSeconds(1).toString()), 400)
            assertEquals("BOOKING_INVALID_INPUT", shortened["code"].asText())
            assertEquals("checkOut", shortened["params"]["field"].asText())
            assertEquals("IN_HOUSE_STAY_CAN_ONLY_EXTEND", shortened["params"]["reason"].asText())
            val missing = call(post("$base/reservations/$id/extend"), owner, emptyMap<String, Any>(), 400)
            assertEquals("CHECK_OUT_REQUIRED", missing["params"]["reason"].asText())
            val malformed = call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to "invalid"), 400)
            assertEquals("INVALID_DATE_TIME_FORMAT", malformed["params"]["reason"].asText())
            call(
                post("$base/reservations/$id/move"),
                owner,
                mapOf("roomId" to "r103", "reason" to "Dirty rooms cannot receive guests"),
                409,
            )
            assertEquals(
                CHECK_OUT,
                jdbc.queryForObject("select expires_at from reservations where id=?", Timestamp::class.java, id)!!.toInstant(),
            )
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals("READY", roomStatus("r102"))
            assertEquals(0, count("select count(*) from requests where origin='checkout_finalized'"))
        }

        @Test fun `native edge extension after old expiry must also be after now and refuses without effects`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val before = jdbc.queryForMap("select * from reservations where id=?", id)
            val charges = jdbc.queryForList("select * from folio_charges order by id")
            clock.now = CHECK_OUT.plusSeconds(3600)
            relogin()
            for (proposed in listOf(clock.now.minusSeconds(1), clock.now)) {
                val refused = call(post("$base/reservations/$id/extend"), owner, mapOf("checkOut" to "$proposed"), 400)
                assertEquals("BOOKING_INVALID_INPUT", refused["code"].asText())
                assertEquals("checkOut", refused["params"]["field"].asText())
                assertEquals("CHECK_OUT_MUST_BE_IN_FUTURE", refused["params"]["reason"].asText())
                assertEquals(before, jdbc.queryForMap("select * from reservations where id=?", id))
                assertEquals(charges, jdbc.queryForList("select * from folio_charges order by id"))
            }
        }

        @Test fun `native edge fractional expiry normalizes before hourly pricing and idempotent reception fingerprint`() {
            val soldUntil = START.plus(Duration.ofHours(2))
            val key = "fractional-hour-expiry"

            fun receive(
                out: Instant,
                expected: Int,
            ) = call(
                post("$base/reservations/walk-in").header("Idempotency-Key", key),
                clerk,
                mapOf("roomId" to "r101", "checkOut" to out.toString(), "ratePlan" to "HOUR", "people" to listOf(nativePerson("r101"))),
                expected,
            )
            val received = receive(soldUntil.plusNanos(1_000_000), 201)
            val id = received["reservation"]["id"].asText()
            assertEquals(
                soldUntil,
                jdbc.queryForObject("select expires_at from reservations where id=?", Timestamp::class.java, id)!!.toInstant(),
            )
            assertEquals(150_000L, call(get("$base/reservations/$id/management"), owner)["price"]["roomTotal"].asLong())
            assertEquals(id, receive(soldUntil.plusNanos(900_000_000), 200)["reservation"]["id"].asText())
            val extendedUntil = soldUntil.plus(Duration.ofHours(1))
            val extended =
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to extendedUntil.plusNanos(1_000_000).toString()),
                )
            assertEquals(extendedUntil.toString(), extended["checkOut"].asText())
            assertEquals(200_000L, extended["price"]["roomTotal"].asLong())
            assertEquals(
                extended,
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to extendedUntil.plusNanos(900_000_000).toString()),
                ),
            )
            assertEquals(1, count("select count(*) from reservation_reception_requests"))
            assertEquals(1, count("select count(*) from folio_charges where type='ROOM'"))
        }

        @Test fun `native edge hourly stays spanning midnight extend from the accepted last hour`() {
            val soldUntil = START.plus(Duration.ofHours(26))
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "long-hour-stay"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to soldUntil.toString(),
                        "ratePlan" to "HOUR",
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val initial = call(get("$base/reservations/$id/management"), owner)["price"]["roomTotal"].asLong()
            assertEquals(1_350_000L, initial)
            val extension = mapOf("checkOut" to soldUntil.plus(Duration.ofHours(1)).toString())
            val extended = call(post("$base/reservations/$id/extend"), owner, extension)
            assertEquals(initial + 50_000L, extended["price"]["roomTotal"].asLong())
            assertEquals(extended, call(post("$base/reservations/$id/extend"), owner, extension))
            assertEquals(1, extended["price"]["nights"].size())
            assertEquals(initial + 50_000L, extended["price"]["nights"][0]["amount"].asLong())
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native edge an overnight admission after midnight extends without quoting before its actual admission`() {
            clock.now = Instant.parse("2026-09-25T19:00:00Z") // 02:00 local on 26 September, previous overnight night.
            relogin()
            val soldUntil = Instant.parse("2026-09-26T05:00:00Z")
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "after-midnight-overnight"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to soldUntil.toString(),
                        "ratePlan" to "OVERNIGHT",
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val extended =
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to soldUntil.plus(Duration.ofDays(1)).toString()),
                )
            assertEquals(800_000L, extended["price"]["roomTotal"].asLong())
            assertEquals(listOf("2026-09-25", "2026-09-26"), extended["price"]["nights"].map { it["date"].asText() })
            assertEquals(listOf(300_000L, 500_000L), extended["price"]["nights"].map { it["amount"].asLong() })
        }

        @Test fun `native edge a business day admission before dawn extends without recharging its original night`() {
            clock.now = Instant.parse("2026-09-25T19:00:00Z")
            relogin()
            val soldUntil = Instant.parse("2026-09-26T05:00:00Z")
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "before-dawn-day"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to soldUntil.toString(),
                        "ratePlan" to "DAY",
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val extended =
                call(
                    post("$base/reservations/$id/extend"),
                    owner,
                    mapOf("checkOut" to soldUntil.plus(Duration.ofDays(1)).toString()),
                )
            assertEquals(1_000_000L, extended["price"]["roomTotal"].asLong())
            assertEquals(listOf("2026-09-25", "2026-09-26"), extended["price"]["nights"].map { it["date"].asText() })
        }

        @Test fun `native edge moving an overnight admission after midnight retains a consumed night without a new rate quote`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('native-unpriced-type','hotel-a','NUP','Unpriced upgrade',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','native-unpriced-type','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            clock.now = Instant.parse("2026-09-25T19:00:00Z")
            relogin()
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "after-midnight-move"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to "2026-09-26T05:00:00Z",
                        "ratePlan" to "OVERNIGHT",
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val moved =
                call(
                    post("$base/reservations/$id/move"),
                    owner,
                    mapOf("roomId" to "r105", "reason" to "Move during already priced overnight", "rerate" to true),
                )
            assertEquals(300_000L, moved["price"]["roomTotal"].asLong())
            assertEquals("r101", moved["price"]["nights"][0]["roomId"].asText())
            assertEquals("type-hotel-a", moved["price"]["nights"][0]["roomTypeId"].asText())
            assertEquals("native-unpriced-type", moved["roomTypeId"].asText())
            assertEquals("DIRTY", roomStatus("r101"))
            assertEquals("OCCUPIED", roomStatus("r105"))
        }

        @Test fun `native edge concurrent identical extensions converge on one quote and one charge`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val attempts =
                    (1..2).map {
                        pool.submit<JsonNode> {
                            ready.countDown()
                            check(start.await(20, TimeUnit.SECONDS))
                            call(
                                post("$base/reservations/$id/extend"),
                                owner,
                                mapOf("checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString()),
                            )
                        }
                    }
                assertTrue(ready.await(20, TimeUnit.SECONDS))
                start.countDown()
                val results = attempts.map { it.get(20, TimeUnit.SECONDS) }
                assertEquals(results[0], results[1])
                assertEquals(1_000_000L, results[0]["price"]["roomTotal"].asLong())
                assertEquals(1, count("select count(*) from folio_charges where folio_id='$folio' and type='ROOM'"))
                assertEquals(
                    1_000_000L,
                    jdbc.queryForObject("select sum(amount) from folio_charges where folio_id=?", Long::class.java, folio),
                )
                assertEquals(0, count("select count(*) from bookings"))
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `native reservation guest request opens the checkout and reception sends the one inspection`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val guest = received["guestCredential"]["accessToken"].asText()
            call(get("/api/booking/guest/checkout-request"), guest, expected = 204)
            val request = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("ROOM", request["progress"]["scope"].asText())
            assertEquals("GUEST", request["triggerSource"].asText())
            assertFalse(request["progress"]["inspectionRequired"].asBoolean())
            assertEquals(request, call(post("/api/booking/guest/checkout-request"), guest))
            assertEquals(request, call(get("/api/booking/guest/checkout-request"), guest))
            assertEquals(0, count("select count(*) from bookings"))
            assertEquals(1, count("select count(*) from reservation_checkout_intents where reservation_id='$id'"))
            assertEquals(0, count("select count(*) from requests where reservation_id='$id' and origin='checkout_inspection'"))
            assertEquals("NOT_STARTED", call(get("$base/reservations/$id/checkout/preview"), owner)["state"].asText())
            val adopted = call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            assertEquals("INSPECTION_PENDING", adopted["state"].asText())
            assertEquals("GUEST", adopted["triggerSource"].asText())
            assertEquals(1, count("select count(*) from requests where reservation_id='$id' and origin='checkout_inspection'"))
            val preview = call(get("$base/reservations/$id/checkout/preview"), owner)
            assertEquals("INSPECTION_PENDING", preview["state"].asText())
            assertEquals(adopted["inspectionTaskId"], preview["inspectionTaskId"])
            assertEquals(adopted, call(post("$base/reservations/$id/checkout/inspection-requested"), owner))
            assertEquals(
                adopted["inspectionTaskId"],
                call(post("$base/reservations/$id/checkout"), owner, emptyMap<String, Any>())["inspectionTaskId"],
            )
            assertEquals(1, count("select count(*) from requests where reservation_id='$id' and origin='checkout_inspection'"))
            assertFalse(request.toString().contains("roomTotal"))
            assertFalse(request.toString().contains("amount"))
        }

        @Test fun `native reservation guest request offers the inspection to the housekeeping on duty`() {
            staff("housekeeper", listOf("task.task.read", "task.task.claim", "task.task.complete"), listOf("housekeeper"))
            login("STAFF", "housekeeper@example.test", "hotel-a")
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()

            call(post("/api/booking/guest/checkout-request"), received["guestCredential"]["accessToken"].asText())
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)

            val task = jdbc.queryForMap("select id,status from requests where reservation_id=? and origin='checkout_inspection'", id)
            assertEquals("broadcasted", task["status"])
            assertEquals(listOf("housekeeper"), notified("TASK_AVAILABLE", task["id"] as String))
            assertEquals(emptyList<String>(), notified("TASK_ESCALATED", task["id"] as String))
        }

        @Test fun `native reservation guest request with no housekeeper on duty goes straight to reception`() {
            staff("desk", CLERK_PERMISSIONS + "task.task.assign", listOf("receptionist"))
            login("STAFF", "desk@example.test", "hotel-a")
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()

            call(post("/api/booking/guest/checkout-request"), received["guestCredential"]["accessToken"].asText())
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)

            val task =
                jdbc.queryForMap("select id,status,case_id from requests where reservation_id=? and origin='checkout_inspection'", id)
            val taskId = task["id"] as String
            assertEquals("escalated_to_reception", task["status"])
            assertEquals(listOf("desk"), notified("TASK_ESCALATED", taskId))
            assertEquals(emptyList<String>(), notified("TASK_AVAILABLE", taskId))
            assertEquals(
                1,
                count("select count(*) from request_activities where request_id='$taskId' and action='escalated'"),
            )
            // The checkout case draws reception being told in place of the reminder and escalation timers.
            val path = processSteps(task["case_id"] as String)
            assertTrue("COMPLETE:Event_EscalationDue" in path && "START:Task_NotifyReception" in path, "$path")
            // Reception is due to assign; the assignment itself starts and completes the step.
            assertEquals("SCHEDULE:Task_ReceptionAssign", path.last())
        }

        @Test fun `native reservation cancel withdraws inspection and a later request opens a fresh chat generation`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val guest = received["guestCredential"]["accessToken"].asText()
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            val chat = call(post("$base/reservations/$id/checkout-chat/claim"), clerk)
            assertEquals(chat, call(get("/api/booking/guest/checkout-request"), guest)["chat"])
            assertEquals(1, count("select count(*) from requests where reservation_id='$id' and origin='checkout_inspection'"))
            call(post("$base/reservations/$id/checkout/cancel"), owner, expected = 204)
            call(get("/api/booking/guest/checkout-request"), guest, expected = 204)
            assertEquals(
                0,
                count(
                    "select count(*) from requests where reservation_id='$id' and origin='checkout_inspection' and status not like 'cancelled%'",
                ),
            )
            assertEquals("OCCUPIED", roomStatus("r101"))
            val restarted = call(post("/api/booking/guest/checkout-request"), guest)
            assertNotEquals(requested["initiatedAt"], restarted["initiatedAt"])
            assertTrue(restarted["chat"].isNull)
            val newChat = call(post("$base/reservations/$id/checkout-chat/claim"), clerk)
            assertNotEquals(chat["channelId"], newChat["channelId"])
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native reservation guest progress observes housekeeping completion without changing the intent`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val guest = received["guestCredential"]["accessToken"].asText()
            call(post("/api/booking/guest/checkout-request"), guest)
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            call(post("$base/reservations/$id/checkout"), owner, emptyMap<String, Any>())
            completeInspection(id)
            val before = jdbc.queryForMap("select * from reservation_checkout_intents where reservation_id=?", id)
            val progress = call(get("/api/booking/guest/checkout-request"), guest)["progress"]
            assertFalse(progress["inspectionCompletedAt"].isNull)
            assertTrue(progress["chargesRecordedAt"].isNull)
            assertEquals(before, jdbc.queryForMap("select * from reservation_checkout_intents where reservation_id=?", id))
        }

        @Test fun `native reservation canonical intent blocks competing legacy booking checkout entry points`() {
            val bookingId = booking(listOf("r101", "r102"))
            val row = room(bookingId)
            val checked = checkIn(bookingId, row, mapOf("people" to listOf(person("Nguyen Van Khach", "012345678901"))))
            val guest = checked["guestCredential"]["accessToken"].asText()
            call(post("$base/reservations/$row/checkout"), owner, mapOf("confirmEarlyDeparture" to true))
            assertEquals("RESERVATION_CHECKOUT_STARTED", step(bookingId, "initiate", expected = 409)["code"].asText())
            val request = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("ROOM", request["progress"]["scope"].asText())
            assertEquals(0, count("select count(*) from booking_checkouts"))
            assertEquals(1, count("select count(*) from reservation_checkout_intents where reservation_id='$row' and cancelled_at is null"))
        }

        @Test fun `native reservation cancelling a priced early departure restores the original room quote`() {
            val received =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "restore-price"),
                    clerk,
                    mapOf(
                        "roomId" to "r101",
                        "checkOut" to CHECK_OUT.plus(Duration.ofDays(2)).toString(),
                        "people" to listOf(nativePerson("r101")),
                    ),
                    201,
                )
            val id = received["reservation"]["id"].asText()
            val total = jdbc.queryForObject("select room_total from reservations where id=?", Long::class.java, id)
            call(post("$base/reservations/$id/checkout"), owner, noFeeReview() + ("confirmEarlyDeparture" to true))
            assertTrue(jdbc.queryForObject("select room_total from reservations where id=?", Long::class.java, id)!! < total!!)
            call(post("$base/reservations/$id/checkout/cancel"), owner, expected = 204)
            assertEquals(total, jdbc.queryForObject("select room_total from reservations where id=?", Long::class.java, id))
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals(0, count("select count(*) from bookings"))
        }

        private fun noFeeReview(version: Long = 0): Map<String, Any> =
            mapOf(
                "extras" to emptyList<Any>(),
                "reviewNote" to "Đã kiểm tra, không thu phí",
                "expectedReviewVersion" to version,
            )

        @Test fun `checkout fee reviews persist and reject stale writes without duplicating charges`() {
            val id = nativeReservation()["reservation"]["id"].asText()
            val path = "$base/reservations/$id/checkout"
            val before = count("select count(*) from folio_charges")
            repeat(2) { assertEquals("NOT_STARTED", call(get("$path/preview"), owner)["state"].asText()) }
            assertEquals(0, count("select count(*) from reservation_checkout_intents"))
            call(post("$path/inspection-requested"), owner)
            completeInspection(id)
            val preview = call(get("$path/preview"), owner)
            assertEquals("REVIEW_REQUIRED", preview["state"].asText())
            assertTrue(!preview["inspectionTaskId"].isNull)
            assertEquals(before, count("select count(*) from folio_charges"))
            val review =
                noFeeReview() +
                    mapOf(
                        "extras" to
                            listOf(
                                mapOf(
                                    "description" to "Ly hỏng",
                                    "quantity" to 1,
                                    "unitAmount" to 50000,
                                    "vat" to "HOTEL_RATE",
                                ),
                            ),
                        "confirmEarlyDeparture" to true,
                    )
            call(post(path), owner, review)
            val saved = call(get("$path/preview"), owner)
            assertEquals(1L, saved["reviewVersion"].asLong())
            assertEquals(review["reviewNote"], saved["reviewNote"].asText())
            assertEquals("BOOKING_CONFLICT", call(post(path), owner, review, 409)["code"].asText())
            assertEquals(1, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
            call(post(path), owner, noFeeReview(1) + ("confirmEarlyDeparture" to true))
            assertEquals(0, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
            assertEquals(2L, call(get("$path/preview"), owner)["reviewVersion"].asLong())
            call(get("$path/preview"), viewer, expected = 403)
            call(get("/api/booking/accommodations/hotel-b/reservations/$id/checkout/preview"), otherOwner, expected = 404)
        }

        @Test fun `native checkout rejects unsafe charges and rolls back the review and ledger`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val path = "$base/reservations/$id/checkout"
            val before = call(get("$path/preview"), owner)
            val chargeCount = count("select count(*) from folio_charges")

            fun line(
                quantity: Int,
                vat: String = "NONE",
            ) = mapOf("description" to "Damage", "quantity" to quantity, "unitAmount" to 1_000_000_000_000L, "vat" to vat)
            listOf(listOf(line(10000)), listOf(line(5000), line(5000)), listOf(line(9000, "FULL_RATE"))).forEach { extras ->
                call(post(path), owner, noFeeReview() + mapOf("extras" to extras), 400)
                assertEquals(chargeCount, count("select count(*) from folio_charges"))
                assertEquals(0, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
                assertEquals(before["reviewVersion"], call(get("$path/preview"), owner)["reviewVersion"])
            }
            call(post(path), owner, noFeeReview())
            assertEquals(1L, call(get("$path/preview"), owner)["reviewVersion"].asLong())
        }

        @Test fun `native reservation checkout extras survive absent retries and clear only with explicit empty input`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val path = "$base/reservations/$id/checkout"
            call(
                post(path),
                owner,
                noFeeReview() +
                    mapOf(
                        "extras" to
                            listOf(
                                mapOf("description" to "Minibar", "quantity" to 2, "unitAmount" to 10000, "vat" to "HOTEL_RATE"),
                            ),
                    ),
            )
            assertEquals(1, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
            call(post(path), owner, emptyMap<String, Any>())
            assertEquals(1, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
            call(post(path), owner, noFeeReview(1))
            assertEquals(0, count("select count(*) from folio_charges where ref_type='ROOM_CHECKOUT_EXTRA'"))
        }

        @Test fun `booked individual guest request is durable and discoverable, and its inspection is sent only when the desk chooses`() {
            val bookingId = booking(listOf("r101", "r102"))
            val first = row(bookingId, "r101")
            val second = row(bookingId, "r102")
            val guest =
                checkIn(bookingId, first, mapOf("people" to listOf(person("Khach Mot", "012345678901"))))[
                    "guestCredential",
                ]["accessToken"].asText()
            checkIn(bookingId, second, mapOf("people" to listOf(person("Khach Hai", "012345678902"))))
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("ROOM", requested["progress"]["scope"].asText())
            assertEquals(requested, call(post("/api/booking/guest/checkout-request"), guest))
            assertEquals(requested, call(get("/api/booking/guest/checkout-request"), guest))
            assertEquals(1, count("select count(*) from reservation_checkout_intents"))
            // The guest's request sends nobody to inspect the room: reception chooses.
            assertEquals(0, count("select count(*) from requests where origin='checkout_inspection'"))
            assertEquals("IN_PROGRESS", listedStage(first)["checkoutStage"].asText())
            assertEquals("NOT_STARTED", call(get("$base/reservations/$first/checkout/preview"), owner)["state"].asText())
            call(post("$base/reservations/$first/checkout/inspection-requested"), owner)
            assertEquals(1, count("select count(*) from requests where origin='checkout_inspection'"))
            assertEquals("AWAITING_INSPECTION", listedStage(first)["checkoutStage"].asText())
            assertTrue(listedStage(second)["checkoutStage"].isNull)
            val feed = "$base/reservations/managed?checkoutPending=true"
            assertEquals(listOf(first), call(get(feed), owner)["items"].map { it["id"].asText() })
            assertTrue(
                call(get("/api/booking/accommodations/hotel-b/reservations/managed?checkoutPending=true"), otherOwner)["items"].isEmpty,
            )
            call(get("/api/booking/accommodations/hotel-b/reservations/$first/checkout/preview"), otherOwner, expected = 404)
            val preview = call(get("$base/reservations/$first/checkout/preview"), owner)
            assertEquals("INSPECTION_PENDING", preview["state"].asText())
            assertEquals("RESERVATION_CHECKOUT_STARTED", step(bookingId, "initiate", expected = 409)["code"].asText())
            assertEquals("RESERVATION_CHECKOUT_STARTED", step(bookingId, "cancel", expected = 409)["code"].asText())
            assertEquals(
                "RESERVATION_CHECKOUT_STARTED",
                call(
                    post("$base/bookings/$bookingId/checkout/cancel").param("bookingRoomId", first),
                    owner,
                    expected = 409,
                )["code"].asText(),
            )
            val pending = call(post("$base/reservations/$first/checkout"), owner, mapOf("keyReturned" to true))
            assertEquals("INSPECTION_PENDING", pending["state"].asText())
            val task = pending["inspectionTaskId"].asText()
            assertEquals(preview["inspectionTaskId"].asText(), task)
            assertEquals(
                task,
                call(post("$base/reservations/$first/checkout"), owner, emptyMap<String, Any>())["inspectionTaskId"].asText(),
            )
            assertEquals(1, count("select count(*) from requests where origin='checkout_inspection'"))
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, second))
            call(post("$base/reservations/$first/checkout/cancel"), owner, expected = 204)
            assertTrue(call(get(feed), owner)["items"].isEmpty)
            assertNull(jdbc.queryForObject("select checkout_requested_at from reservations where id=?", Timestamp::class.java, first))
            call(get("/api/booking/guest/checkout-request"), guest, expected = 204)
            val restarted = call(post("/api/booking/guest/checkout-request"), guest)
            assertTrue(restarted["initiatedAt"] != requested["initiatedAt"])
            assertEquals(listOf(first), call(get(feed), owner)["items"].map { it["id"].asText() })
        }

        @Test fun `booked individual checkout settles only its separate refund while the other room remains in house`() {
            val bookingId = booking(listOf("r101", "r102"))
            val first = row(bookingId, "r101")
            val second = row(bookingId, "r102")
            val guest =
                checkIn(
                    bookingId,
                    first,
                    mapOf("people" to listOf(person("Khach Mot", "012345678901")), "paymentMode" to "SEPARATE"),
                )["guestCredential"]["accessToken"].asText()
            checkIn(bookingId, second, mapOf("people" to listOf(person("Khach Hai", "012345678902"))))
            val billing = "/api/billing/accommodations/hotel-a"
            val folio = call(get("$billing/reservations/$first/folio"), owner)["folios"].single()["folio"]["id"].asText()
            call(post("/api/booking/guest/checkout-request"), guest)
            val path = "$base/reservations/$first/checkout"
            val reviewed = call(post(path), owner, noFeeReview() + ("confirmEarlyDeparture" to true))
            assertEquals("PAYMENT_REQUIRED", reviewed["state"].asText())
            assertEquals(first, reviewed["settlementReservationId"].asText())
            call(
                post("$billing/folios/$folio/payments").param("reservationId", first).header("Idempotency-Key", "individual-overpay"),
                owner,
                mapOf("amount" to reviewed["balance"].asLong() + 10000, "method" to "CARD"),
                201,
            )
            assertEquals("REFUND_REQUIRED", call(post(path), owner, mapOf("keyReturned" to true))["state"].asText())
            assertEquals("IN_PROGRESS", listedStage(first)["checkoutStage"].asText())
            assertNull(finalizedAt(first))
            val refund = post("$billing/folios/$folio/refunds").param("reservationId", first).header("Idempotency-Key", "individual-refund")
            val refundBody = mapOf("amount" to 10000, "method" to "CARD", "reason" to "Hoàn tiền thừa")
            call(refund, owner, refundBody, 201)
            call(
                post("$billing/folios/$folio/refunds").param("reservationId", first).header("Idempotency-Key", "individual-refund"),
                owner,
                refundBody,
                201,
            )
            assertEquals("KEY_RETURN_REQUIRED", call(post(path), owner, emptyMap<String, Any>())["state"].asText())
            assertEquals("CHECKED_OUT", call(post(path), owner, mapOf("keyReturned" to true))["state"].asText())
            assertEquals("CHECKED_OUT", call(post(path), owner, mapOf("keyReturned" to true))["state"].asText())
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, second))
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals("CLOSED", jdbc.queryForObject("select status from folios where id=?", String::class.java, folio))
            assertTrue(call(get("$billing/reservations/$second/folio"), owner)["folios"].single()["folio"]["balance"].asLong() > 0)
        }

        @Test fun `legacy booked room request previews without writes and adopts the original inspection and chat`() {
            staff("legacydesk", CLERK_PERMISSIONS + "communication.message.send")
            val desk = login("STAFF", "legacydesk@example.test", "hotel-a")
            val bookingId = booking(listOf("r101", "r102"))
            val first = row(bookingId, "r101")
            val second = row(bookingId, "r102")
            val guest =
                checkIn(bookingId, first, mapOf("people" to listOf(person("Khach Mot", "012345678901"))))[
                    "guestCredential",
                ]["accessToken"].asText()
            checkIn(bookingId, second, mapOf("people" to listOf(person("Khach Hai", "012345678902"))))
            jdbc.update("update reservations set checkout_requested_at=? where id=?", Timestamp.from(clock.now), first)
            val task = createInspection.execute(CreateCheckoutInspectionTaskCommand("hotel-a", "r101", "Kiểm tra phòng", first)).taskId
            val chat = call(post("$base/bookings/$bookingId/rooms/$first/checkout-chat/claim"), desk)
            val messages = "/api/communication/accommodations/hotel-a/channels/${chat["channelId"].asText()}/messages"
            call(post(messages), desk, mapOf("clientMessageId" to "legacy-evidence", "body" to "Đang kiểm tra phòng"))
            val receipt = call(get("/api/booking/guest/checkout-request"), guest)
            val path = "$base/reservations/$first/checkout"
            repeat(2) {
                val preview = call(get("$path/preview"), owner)
                assertEquals("INSPECTION_PENDING", preview["state"].asText())
                assertEquals(task, preview["inspectionTaskId"].asText())
                assertEquals(receipt, call(get("$path"), owner))
                assertEquals(chat, call(get("$base/reservations/$first/checkout-chat"), desk))
            }
            assertEquals(0, count("select count(*) from reservation_checkout_intents"))
            assertEquals(
                listOf(first),
                call(get("$base/reservations/managed?checkoutPending=true"), owner)["items"].map { it["id"].asText() },
            )
            assertEquals(task, call(post(path), owner, mapOf("keyReturned" to true))["inspectionTaskId"].asText())
            assertEquals(1, count("select count(*) from reservation_checkout_intents"))
            assertEquals(1, count("select count(*) from requests where origin='checkout_inspection'"))
            assertEquals(receipt, call(get("/api/booking/guest/checkout-request"), guest))
            assertEquals(chat, call(post("$base/reservations/$first/checkout-chat/claim"), desk))
            assertEquals(listOf("Đang kiểm tra phòng"), call(get(messages), desk).map { it["body"].asText() })
            completeInspection(first)
            assertEquals("REVIEW_REQUIRED", call(post(path), owner, mapOf("keyReturned" to true))["state"].asText())
            assertEquals(
                "CHECKED_OUT",
                call(
                    post(path),
                    owner,
                    noFeeReview() + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )["state"].asText(),
            )
            assertEquals("IN_HOUSE", jdbc.queryForObject("select status from reservations where id=?", String::class.java, second))
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals("OPEN", jdbc.queryForObject("select status from folios where booking_id=?", String::class.java, bookingId))
            assertEquals(0, count("select count(*) from booking_checkouts"))
        }

        @Test fun `a hotel's Owner and managers read and send in its checkout chat while other staff and other hotels are refused`() {
            staff("chatdesk", CLERK_PERMISSIONS + "communication.message.send")
            staff("chatmanager", emptyList(), listOf("manager"))
            staff("chatpool", CLERK_PERMISSIONS + "communication.message.send", listOf("receptionist"))
            staff("otherboss", emptyList(), listOf("manager"), hotel = "hotel-b")
            val desk = login("STAFF", "chatdesk@example.test", "hotel-a")
            val manager = login("STAFF", "chatmanager@example.test", "hotel-a")
            val pool = login("STAFF", "chatpool@example.test", "hotel-a")
            val otherManager = login("STAFF", "otherboss@example.test", "hotel-b")
            val bookingId = booking(listOf("r101"))
            val stay = row(bookingId, "r101")
            val guest =
                checkIn(
                    bookingId,
                    stay,
                    mapOf("people" to listOf(person("Khach Mot", "012345678901"))),
                )["guestCredential"]["accessToken"].asText()
            jdbc.update("update reservations set checkout_requested_at=? where id=?", Timestamp.from(clock.now), stay)
            val chat = call(post("$base/bookings/$bookingId/rooms/$stay/checkout-chat/claim"), desk)
            val directory = "/api/communication/accommodations/hotel-a/channels"
            val channel = "$directory/${chat["channelId"].asText()}"
            call(post("$channel/messages"), desk, mapOf("clientMessageId" to "desk-hello", "body" to "Chào anh"))
            // Mobile discovers the open checkout from this directory, without a notice or a claim.
            for (reader in listOf(manager, owner, desk)) {
                assertTrue(call(get(directory), reader)["items"].any { it["id"] == chat["channelId"] })
            }
            assertFalse(call(get(directory), pool)["items"].any { it["id"] == chat["channelId"] })
            call(get(directory), otherManager, expected = 403)
            call(get(directory), otherOwner, expected = 403)
            // The receptionist who took the checkout is not the only one who may follow it: the hotel's administrators are.
            for ((token, key) in listOf(manager to "manager-hello", owner to "owner-hello")) {
                assertEquals(chat["channelId"].asText(), call(get(channel), token)["id"].asText())
                assertTrue("Chào anh" in call(get("$channel/messages"), token).map { it["body"].asText() })
                call(post("$channel/messages"), token, mapOf("clientMessageId" to key, "body" to "Cho tôi hỗ trợ ($key)"))
            }
            // The fixed test clock gives every message one timestamp, so the guest's page is compared as a set.
            assertEquals(
                setOf("Chào anh", "Cho tôi hỗ trợ (manager-hello)", "Cho tôi hỗ trợ (owner-hello)"),
                call(get("$channel/messages"), guest).map { it["body"].asText() }.toSet(),
            )
            for (denied in listOf(pool, otherManager, otherOwner)) {
                call(get(channel), denied, expected = 403)
                call(get("$channel/messages"), denied, expected = 403)
                call(post("$channel/messages"), denied, mapOf("clientMessageId" to "denied", "body" to "No"), 403)
            }
            jdbc.update("update reservations set checkout_requested_at=null where id=?", stay)
            for (reader in listOf(manager, owner, desk)) {
                assertFalse(call(get(directory), reader)["items"].any { it["id"] == chat["channelId"] })
                assertFalse(call(get(channel), reader)["active"].asBoolean())
            }
        }

        @Test fun `native reservation last occupied booked guest may request departure before pending siblings arrive`() {
            val bookingId = booking(listOf("r101", "r102"))
            val id = room(bookingId)
            val checked = checkIn(bookingId, id, mapOf("people" to listOf(person("Nguyen Van Khach", "012345678901"))))
            val guest = checked["guestCredential"]["accessToken"].asText()
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("ROOM", requested["progress"]["scope"].asText())
            assertEquals("GUEST", requested["triggerSource"].asText())
            assertEquals(requested, call(post("/api/booking/guest/checkout-request"), guest))
            assertEquals(1, count("select count(*) from reservations where booking_id='$bookingId' and status='PENDING'"))
            assertEquals(0, count("select count(*) from booking_checkouts"))
            assertEquals(1, count("select count(*) from reservation_checkout_intents where reservation_id='$id'"))
        }

        @Test fun `native reservation departure preserves a pending arrival on the shared booking account`() {
            val bookingId = booking(listOf("r101", "r102"))
            val id = room(bookingId)
            val physicalRoom = jdbc.queryForObject("select room_id from reservations where id=?", String::class.java, id)!!
            checkIn(bookingId, id, mapOf("people" to listOf(person("Nguyen Van Khach", "012345678901"))))
            val result =
                call(
                    post("$base/reservations/$id/checkout"),
                    owner,
                    noFeeReview() + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )
            assertEquals("CHECKED_OUT", result["state"].asText())
            assertEquals("DIRTY", roomStatus(physicalRoom))
            assertEquals(1, count("select count(*) from reservations where booking_id='$bookingId' and status='PENDING'"))
            assertEquals(1, count("select count(*) from folios where booking_id='$bookingId' and status='OPEN'"))
            assertEquals(2, count("select count(*) from folio_reservations where money_kind='STAY'"))
            assertEquals(1, count("select count(*) from bookings"))
        }

        @Test fun `stale walk-in availability is rejected after another desk admits the room`() {
            val available = call(get("$base/availability?checkIn=$START&checkOut=$CHECK_OUT"), clerk)
            assertTrue(available["items"].single { it["roomId"].asText() == "r101" }["available"].asBoolean())
            nativeReservation()
            val rejected =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "stale-desk"),
                    clerk,
                    mapOf("roomId" to "r101", "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson("r101"))),
                    409,
                )
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", rejected["code"].asText())
            assertEquals(1, count("select count(*) from reservations where room_id='r101' and status='IN_HOUSE'"))
        }

        @Test fun `a walk-in whose transaction rolls back after it was counted is not counted`() {
            val checkedIn = counted("stayflow.checkins")
            // The reception record is the last write of the walk-in, after the check-in was handed to the counter.
            jdbc.execute(
                "create function fail_reception_record() returns trigger language plpgsql as " +
                    "\$\$ begin raise exception 'reception record refused'; end \$\$",
            )
            jdbc.execute(
                "create trigger fail_reception_record before insert on reservation_reception_requests " +
                    "for each row execute function fail_reception_record()",
            )
            try {
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "rolled-back"),
                    clerk,
                    mapOf("roomId" to "r101", "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson("r101"))),
                    500,
                )
            } finally {
                jdbc.execute("drop trigger fail_reception_record on reservation_reception_requests")
                jdbc.execute("drop function fail_reception_record()")
            }
            assertEquals(0, count("select count(*) from reservations"))
            assertEquals(checkedIn, counted("stayflow.checkins"))
        }

        @Test fun `native reservation walk-in creates a stay folio and occupants without a booking and replays safely`() {
            val checkedIn = counted("stayflow.checkins")
            val received = nativeReservation()
            assertEquals(checkedIn + 1, counted("stayflow.checkins"))
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            assertEquals(0, count("select count(*) from bookings"))
            assertEquals(
                1,
                count("select count(*) from reservations where booking_id is null and status='IN_HOUSE' and checked_in_at is not null"),
            )
            assertEquals(1, count("select count(*) from folios where booking_id is null and primary_reservation_id='$id'"))
            assertEquals(1, count("select count(*) from guest_common where reservation_id='$id' and booking_id is null"))
            assertEquals("OCCUPIED", roomStatus("r101"))
            val replay =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "native-r101"),
                    clerk,
                    mapOf("roomId" to "r101", "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson("r101"))),
                )
            assertTrue(replay["idempotent"].asBoolean())
            assertEquals(id, replay["reservation"]["id"].asText())
            assertEquals(folio, replay["folioId"].asText())
            assertEquals(1, count("select count(*) from reservations"))
            // A replay is the same check-in, not another one.
            assertEquals(checkedIn + 1, counted("stayflow.checkins"))
            val changed =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "native-r101"),
                    clerk,
                    mapOf("roomId" to "r102", "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson("r101"))),
                    409,
                )
            assertEquals("RESERVATION_IDEMPOTENCY_CONFLICT", changed["code"].asText())
        }

        private fun externalArrival(
            roomId: String = "r101",
            key: String = "external-$roomId",
            extra: Map<String, Any> = emptyMap(),
            expected: Int = 201,
        ): JsonNode =
            call(
                post("$base/reservations/walk-in").header("Idempotency-Key", key),
                clerk,
                mapOf("roomId" to roomId, "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson(roomId))) + extra,
                expected,
            )

        /** The hotel's external PMS reports room PMS 101 (r101) in [status], with the PMS stay it is occupied by. */
        private fun report(
            status: String,
            stay: Map<String, String>? = null,
        ) = call(
            post("/api/property/accommodations/hotel-a/pms-sync/room-statuses"),
            owner,
            mapOf(
                "items" to listOf(mapOf("roomName" to "PMS 101", "status" to status) + (stay?.let { mapOf("stay" to it) } ?: emptyMap())),
            ),
        )

        @Test fun `external PMS arrival seats the group without money and replays safely (T11)`() {
            val created =
                externalPms {
                    val context = call(get("$base/reservations/context"), clerk)
                    assertEquals(listOf("READY", "OCCUPIED"), context["arrivalRoomStatuses"].map { it.asText() })
                    assertTrue(context["arrivalRatePlans"].isEmpty)
                    val received = externalArrival()
                    val id = received["reservation"]["id"].asText()
                    assertTrue(received["folioId"].isNull)
                    assertTrue(received["guestCredential"]["accessToken"].asText().isNotBlank())
                    assertEquals(0, count("select count(*) from folios"))
                    assertEquals(0, count("select count(*) from bookings"))
                    assertEquals(
                        1,
                        count(
                            "select count(*) from reservations where id='$id' and stay_kind='EXTERNAL' and status='IN_HOUSE' " +
                                "and booking_id is null and rate_plan is null and checked_in_at is not null",
                        ),
                    )
                    assertEquals(1, count("select count(*) from guest_common where reservation_id='$id' and booking_id is null"))
                    assertEquals("OCCUPIED", roomStatus("r101"))
                    val replay = externalArrival(expected = 200)
                    assertTrue(replay["idempotent"].asBoolean())
                    assertEquals(id, replay["reservation"]["id"].asText())
                    assertTrue(replay["folioId"].isNull)
                    assertEquals(1, count("select count(*) from reservations"))
                    assertEquals(0, count("select count(*) from folios"))
                    id
                }
            // A replay after the hotel moved to StayFlow answers the stay it created, still money-free.
            val replay = externalArrival(expected = 200)
            assertEquals(created, replay["reservation"]["id"].asText())
            assertTrue(replay["folioId"].isNull)
            assertEquals(0, count("select count(*) from folios"))
            assertEquals(1, count("select count(*) from reservations where stay_kind='EXTERNAL'"))
            // StayFlow never prices it later either: its room and dates still belong to the PMS that admitted it.
            val stayPath = "$base/reservations/$created"
            val later = CHECK_OUT.plus(Duration.ofDays(3)).toString()
            assertEquals(
                "RESERVATION_PMS_EXTERNAL_NO_FOLIO",
                call(post("$stayPath/extend"), owner, mapOf("checkOut" to later), 409)["code"].asText(),
            )
            assertEquals(
                "RESERVATION_PMS_EXTERNAL_NO_FOLIO",
                call(post("$stayPath/move"), owner, mapOf("roomId" to "r102", "reason" to "Moved"), 409)["code"].asText(),
            )
            assertEquals("RESERVATION_CHECKOUT_REQUIRED", call(post("$stayPath/close"), owner, expected = 409)["code"].asText())
            assertEquals(0, count("select count(*) from folios"))
        }

        @Test fun `external PMS arrival refuses every money term and the stay quote (T11)`() {
            externalPms {
                for (money in listOf(
                    mapOf("ratePlan" to "DAY"),
                    mapOf("applyEarlySurcharge" to true),
                    mapOf("sharedFolioId" to "folio-1"),
                )) {
                    val refused = externalArrival(key = "money-$money", extra = money, expected = 409)
                    assertEquals("RESERVATION_PMS_EXTERNAL_NO_FOLIO", refused["code"].asText())
                }
                val quote =
                    call(
                        post("/api/pricing/accommodations/hotel-a/quotes"),
                        owner,
                        mapOf(
                            "checkIn" to CHECK_IN.toString(),
                            "checkOut" to CHECK_OUT.toString(),
                            "rooms" to listOf(mapOf("roomTypeId" to "type-hotel-a")),
                        ),
                        409,
                    )
                assertEquals("PRICING_PMS_MODE_EXTERNAL", quote["code"].asText())
                assertEquals(0, count("select count(*) from reservations"))
            }
        }

        @Test fun `external PMS arrival serves a client that waives the early surcharge, charging nothing (T11)`() {
            externalPms {
                val received = externalArrival(extra = mapOf("applyEarlySurcharge" to false))
                assertTrue(received["folioId"].isNull)
                assertEquals(1, count("select count(*) from reservations where stay_kind='EXTERNAL' and rate_plan is null"))
                assertEquals(0, count("select count(*) from folios"))
            }
        }

        @Test fun `external PMS arrival accepts a room the PMS already occupied but not a dirty one (T11)`() {
            jdbc.update("update rooms set room_status_id = 'OCCUPIED-hotel-a' where id = 'r102'")
            externalPms {
                externalArrival("r102")
                assertEquals("OCCUPIED", roomStatus("r102"))
                assertEquals("BOOKING_ROOM_NOT_READY", externalArrival("r103", expected = 409)["code"].asText())
            }
        }

        @Test fun `external PMS stay is listed with its occupants, stays overdue and checks out at the desk without money (T11)`() {
            externalPms {
                val received = externalArrival()
                val id = received["reservation"]["id"].asText()
                val row = call(get("$base/reservations/managed"), owner)["items"].single { it["id"].asText() == id }
                assertTrue(row["ratePlan"].isNull)
                assertTrue(row["price"].isNull)
                assertEquals("IN_HOUSE", row["status"].asText())
                val detail = call(get("$base/reservations/$id/management"), owner)
                assertEquals(1, detail["occupants"].size())

                clock.now = CHECK_OUT.plus(Duration.ofHours(25))
                relogin()
                finalizeDue.execute()
                assertNull(finalizedAt(id))
                assertEquals("OCCUPIED", roomStatus("r101"))
                assertTrue(call(get("$base/reservations/$id/management"), owner)["overdue"].asBoolean())

                // Its room and dates belong to the external PMS; it ends only through its checkout (desk or PMS).
                val stayPath = "$base/reservations/$id"
                assertEquals("RESERVATION_CHECKOUT_REQUIRED", call(post("$stayPath/close"), owner, expected = 409)["code"].asText())
                val later = CHECK_OUT.plus(Duration.ofDays(3)).toString()
                assertEquals(
                    "BOOKING_PMS_MODE_EXTERNAL",
                    call(post("$stayPath/extend"), owner, mapOf("checkOut" to later), 409)["code"].asText(),
                )
                assertEquals(
                    "BOOKING_PMS_MODE_EXTERNAL",
                    call(post("$stayPath/move"), owner, mapOf("roomId" to "r102", "reason" to "Moved"), 409)["code"].asText(),
                )
                assertEquals(0, count("select count(*) from reservation_checkout_intents"))
                val path = "$base/reservations/$id/checkout"
                val money = call(post(path), clerk, mapOf("keyReturned" to true, "reviewNote" to "x"), 409)
                assertEquals("RESERVATION_PMS_EXTERNAL_NO_FOLIO", money["code"].asText())
                val preview = call(get("$path/preview"), clerk)
                assertTrue(preview["folioId"].isNull)
                assertEquals("KEY_RETURN_REQUIRED", call(post(path), clerk, mapOf("keyReturned" to false))["state"].asText())
                assertEquals("IN_PROGRESS", listedStage(id)["checkoutStage"].asText())
                assertTrue(listedStage(id)["price"].isNull)
                assertNull(finalizedAt(id))
                val done = call(post(path), clerk, mapOf("keyReturned" to true))
                assertEquals("CHECKED_OUT", done["state"].asText())
                assertTrue(done["folioId"].isNull)
                assertTrue(finalizedAt(id) != null)
                assertEquals(
                    1,
                    count("select count(*) from reservations where id='$id' and status='CHECKED_OUT' and checked_out_at is not null"),
                )
                assertEquals("DIRTY", roomStatus("r101"))
                val cleaning = count("select count(*) from requests where origin='checkout_finalized'")
                assertEquals(1, cleaning)
                assertEquals(0, count("select count(*) from folios"))
                // The room is DIRTY already, so a later PMS DIRTY is no OCCUPIED -> DIRTY transition and Property calls no PMS
                // checkout; a repeated desk checkout changes nothing either.
                assertEquals("CHECKED_OUT", call(post(path), clerk, mapOf("keyReturned" to true))["state"].asText())
                assertEquals(cleaning, count("select count(*) from requests where origin='checkout_finalized'"))
            }
        }

        @Test fun `the guest of an external PMS stay asks for checkout and the PMS checkout ends that request (T11)`() {
            externalPms {
                val received = externalArrival()
                val id = received["reservation"]["id"].asText()
                val token = received["guestCredential"]["accessToken"].asText()
                call(post("/api/booking/guest/checkout-request"), token)
                assertEquals("IN_PROGRESS", listedStage(id)["checkoutStage"].asText())
                call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
                assertEquals("AWAITING_INSPECTION", listedStage(id)["checkoutStage"].asText())
                val intent = jdbc.queryForMap("select original_price::text as price, finalized_at from reservation_checkout_intents")
                assertNull(intent["price"])
                assertNull(intent["finalized_at"])
                call(get("/api/booking/guest/checkout-request"), token)
                pmsCheckout.execute(FinalizePmsCheckoutCommand("hotel-a", "r101"))
                assertTrue(finalizedAt(id) != null)
                assertEquals(
                    1,
                    count("select count(*) from reservation_checkout_intents where reservation_id='$id' and finalized_at is not null"),
                )
                assertEquals(0, count("select count(*) from folios"))
            }
        }

        @Test fun `an external PMS stay occupied before the desk admits it ends on the PMS dirty report, not at its expiry (T11)`() {
            jdbc.update("update rooms set name = 'PMS 101' where id = 'r101'")
            externalPms {
                report("OCCUPIED", PMS_LINE)
                assertEquals(1, count("select count(*) from reservation_pms_stays where reservation_id is null"))
                val received = externalArrival()
                val id = received["reservation"]["id"].asText()
                assertEquals(1, count("select count(*) from reservation_pms_stays where reservation_id='$id' and cleaning_task_id is null"))
                call(post("/api/booking/guest/checkout-request"), received["guestCredential"]["accessToken"].asText())

                clock.now = CHECK_OUT.plus(Duration.ofHours(25))
                relogin()
                finalizeDue.execute()
                assertNull(finalizedAt(id))
                report("DIRTY")
                assertTrue(finalizedAt(id) != null)
                assertEquals(
                    1,
                    count("select count(*) from reservations where id='$id' and status='CHECKED_OUT' and checked_out_at is not null"),
                )
                assertEquals(
                    1,
                    count(
                        "select count(*) from reservation_checkout_intents where reservation_id='$id' and original_price is null " +
                            "and finalized_at is not null",
                    ),
                )
                assertEquals(
                    1,
                    count("select count(*) from reservation_pms_stays where reservation_id='$id' and cleaning_task_id is not null"),
                )
                report("DIRTY")
                assertEquals(1, count("select count(*) from reservation_pms_stays where cleaning_task_id is not null"))
                assertEquals(0, count("select count(*) from folios"))
            }
        }

        @Test fun `an external PMS stay the PMS reports only once it is overdue still ends on the PMS dirty report (T11)`() {
            jdbc.update("update rooms set name = 'PMS 101' where id = 'r101'")
            externalPms {
                val id = externalArrival()["reservation"]["id"].asText()
                clock.now = CHECK_OUT.plus(Duration.ofHours(2))
                relogin()
                // Overdue, the stay no longer claims the PMS stay the PMS reports now: nothing links the two.
                report("OCCUPIED", PMS_LINE)
                assertEquals(1, count("select count(*) from reservation_pms_stays where reservation_id is null"))
                finalizeDue.execute()
                assertNull(finalizedAt(id))
                report("DIRTY")
                assertTrue(finalizedAt(id) != null)
                assertEquals(1, count("select count(*) from reservations where id='$id' and status='CHECKED_OUT'"))
                assertEquals(1, count("select count(*) from reservation_pms_stays where cleaning_task_id is not null"))
                assertEquals(0, count("select count(*) from folios"))
            }
        }

        /** The cleaning tasks stay ends left in hotel-a's rooms; the one they all share is a single task. */
        private fun cleaningTasks() = count("select count(*) from requests where origin='checkout_finalized'")

        private fun deskCheckout(id: String) =
            assertEquals(
                "CHECKED_OUT",
                call(post("$base/reservations/$id/checkout"), clerk, mapOf("keyReturned" to true))["state"].asText(),
            )

        @Test fun `the desk checkout and a later PMS dirty report of one stay end leave one cleaning task (T11)`() {
            jdbc.update("update rooms set name = 'PMS 101' where id = 'r101'")
            externalPms {
                val id = externalArrival()["reservation"]["id"].asText()
                clock.now = CHECK_OUT.plus(Duration.ofHours(2))
                relogin()
                // Reported once overdue, the PMS stay stays unlinked: the desk checkout cannot know it is this stay's.
                report("OCCUPIED", PMS_LINE)
                deskCheckout(id)
                assertEquals(1, cleaningTasks())
                report("DIRTY")
                assertEquals(1, cleaningTasks())
                assertEquals(
                    1,
                    count(
                        "select count(*) from reservation_pms_stays s join requests t on t.id=s.cleaning_task_id " +
                            "where t.origin='checkout_finalized'",
                    ),
                )
            }
        }

        @Test fun `a PMS dirty report then the desk checkout of one stay end leave one cleaning task (T11)`() {
            jdbc.update("update rooms set name = 'PMS 101' where id = 'r101'")
            externalPms {
                val id = externalArrival()["reservation"]["id"].asText()
                report("OCCUPIED", PMS_LINE)
                report("DIRTY")
                assertTrue(finalizedAt(id) != null)
                assertEquals(1, cleaningTasks())
                deskCheckout(id)
                assertEquals(1, cleaningTasks())
            }
        }

        @Test fun `a PMS that reports the same stay end dirty twice leaves one cleaning task (T11)`() {
            jdbc.update("update rooms set name = 'PMS 101' where id = 'r101'")
            externalPms {
                val id = externalArrival()["reservation"]["id"].asText()
                report("OCCUPIED", PMS_LINE)
                report("DIRTY")
                report("DIRTY")
                assertTrue(finalizedAt(id) != null)
                assertEquals(1, cleaningTasks())
            }
        }

        @Test fun `native reservation checkout commits financial progress and vacates only after settlement and key return`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val folio = received["folioId"].asText()
            val path = "$base/reservations/$id/checkout"
            val body = mapOf("keyReturned" to false, "confirmEarlyDeparture" to true)
            val pending = call(post(path), owner, body + noFeeReview())
            assertEquals("PAYMENT_REQUIRED", pending["state"].asText())
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals(null, finalizedAt(id))
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments").header("Idempotency-Key", "native-payment"),
                owner,
                mapOf("amount" to pending["balance"].asLong(), "method" to "CARD"),
                201,
            )
            assertEquals("KEY_RETURN_REQUIRED", call(post(path), owner, body)["state"].asText())
            assertEquals("CHECKED_OUT", call(post(path), owner, body + ("keyReturned" to true))["state"].asText())
            assertEquals("DIRTY", roomStatus("r101"))
            assertTrue(finalizedAt(id) != null)
            assertEquals("CLOSED", jdbc.queryForObject("select status from folios where id=?", String::class.java, folio))
            assertEquals(1, count("select count(*) from payments"))
            val cleaning = count("select count(*) from requests where origin='checkout_finalized'")
            assertEquals(1, cleaning)
            assertEquals("CHECKED_OUT", call(post(path), owner, body + ("keyReturned" to true))["state"].asText())
            assertEquals(cleaning, count("select count(*) from requests where origin='checkout_finalized'"))
        }

        @Test fun `native reservation inspection is committed before payment and cannot be bypassed by key confirmation`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val path = "$base/reservations/$id/checkout"
            val body = mapOf("keyReturned" to true, "confirmEarlyDeparture" to true)
            call(post("$path/inspection-requested"), owner)
            val pending = call(post(path), owner, body)
            assertEquals("INSPECTION_PENDING", pending["state"].asText())
            assertTrue(pending["inspectionTaskId"].asText().isNotBlank())
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals(null, finalizedAt(id))
            completeInspection(id)
            assertEquals("REVIEW_REQUIRED", call(post(path), owner, body)["state"].asText())
            assertEquals("PAYMENT_REQUIRED", call(post(path), owner, body + noFeeReview())["state"].asText())
        }

        @Test fun `native reservation shared group lets one room depart while the final room settles the group`() {
            val first = nativeReservation()
            val second = nativeReservation("r102", folioId = first["folioId"].asText())
            val body = noFeeReview() + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true)
            val firstId = first["reservation"]["id"].asText()
            val secondId = second["reservation"]["id"].asText()
            assertEquals(first["folioId"], second["folioId"])
            assertEquals(
                "KEY_RETURN_REQUIRED",
                call(post("$base/reservations/$firstId/checkout"), owner, body + ("keyReturned" to false))["state"].asText(),
            )
            assertEquals("IN_PROGRESS", listedStage(firstId)["checkoutStage"].asText())
            assertTrue(listedStage(secondId)["checkoutStage"].isNull)
            assertEquals(
                "CHECKED_OUT",
                call(
                    post("$base/reservations/$firstId/checkout"),
                    owner,
                    mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )["state"].asText(),
            )
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals(
                "PAYMENT_REQUIRED",
                call(post("$base/reservations/${second["reservation"]["id"].asText()}/checkout"), owner, body)["state"].asText(),
            )
            assertEquals("AWAITING_PAYMENT", listedStage(secondId)["checkoutStage"].asText())
            assertEquals(1, count("select count(*) from folios where status='OPEN'"))
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `native reservation permissions and tenant boundaries are checked before reception and folio access`() {
            val body = mapOf("roomId" to "r101", "checkOut" to CHECK_OUT.toString(), "people" to listOf(nativePerson("r101")))
            call(post("$base/reservations/walk-in").header("Idempotency-Key", "denied"), viewer, body, 403)
            assertEquals(0, count("select count(*) from reservations"))
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            call(get("/api/billing/accommodations/hotel-a/reservations/$id/folio"), otherOwner, null, 404)
            call(post("$base/reservations/$id/checkout"), viewer, mapOf("keyReturned" to true), 403)
            assertEquals("OCCUPIED", roomStatus("r101"))
        }

        @Test fun `stayover job schedules real checked-in stays once and yields to checkout`() {
            policy("task.housekeeping", """{"scheduled":true,"intervalDays":1,"serviceAt":"10:00","inspectionRequired":false}""")
            val id = booking(rooms = listOf("r101"), checkOut = START.plus(Duration.ofDays(3)))
            checkIn(id, room(id), mapOf("people" to listOf(person("Demo Stayover Guest", "012345678909"))))
            assertEquals(0, housekeeping.execute())
            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(1, housekeeping.execute())
            assertEquals(0, housekeeping.execute())
            assertEquals(1, count("select count(*) from requests where origin='scheduled_housekeeping'"))
            clock.now = START.plus(Duration.ofDays(2))
            owner = login("OWNER", "owner-a@example.test", null)
            step(id, "initiate", actor = owner)
            assertEquals(0, housekeeping.execute())
            assertEquals(1, count("select count(*) from requests where origin='scheduled_housekeeping'"))
        }

        @Test fun `stayover job schedules no visit while the plan has no tasks`() {
            policy("task.housekeeping", """{"scheduled":true,"intervalDays":1,"serviceAt":"10:00","inspectionRequired":false}""")
            val id = booking(rooms = listOf("r101"), checkOut = START.plus(Duration.ofDays(3)))
            checkIn(id, room(id), mapOf("people" to listOf(person("Demo Stayover Guest", "012345678909"))))
            jdbc.update("delete from subscription_plan_entitlements where permission_code='task.task.create'")
            clock.now = START.plus(Duration.ofDays(1))
            assertEquals(0, housekeeping.execute())
            assertEquals(0, count("select count(*) from requests where origin='scheduled_housekeeping'"))
        }

        @Test fun `resident declarations keep actual room times and move history distinct from booker and debtor`() {
            val plannedArrival = CHECK_IN
            val plannedDeparture = CHECK_OUT
            val id = booking(rooms = listOf("r101"), checkIn = plannedArrival, checkOut = plannedDeparture)
            val bookingRoom = room(id)
            val before = call(get("$base/bookings/$id"), owner)
            assertEquals("guest-hotel-a", before["booker"]["guestId"].asText())
            assertTrue(before["rooms"][0]["checkedInAt"].isNull)
            assertTrue(before["rooms"][0]["checkedOutAt"].isNull)
            assertEquals(0, before["rooms"][0]["occupants"].size())

            clock.now = plannedArrival.plus(Duration.ofMinutes(30))
            relogin()
            val arrived = clock.now
            val adult =
                person("Actual Resident Parent", "012345678919") +
                    mapOf(
                        "documentType" to "cccd",
                        "gender" to "male",
                        "stayPurpose" to "medical_treatment",
                    )
            val newborn =
                person("Actual Resident Newborn", "202609250001", "2026-09-25", "CHILD") +
                    mapOf(
                        "documentType" to "birth_certificate",
                        "gender" to "female",
                        "stayPurpose" to "medical_treatment",
                    )
            val limited = checkIn(id, bookingRoom, mapOf("people" to listOf(adult, newborn)))["booking"]
            // The receptionist has no sensitive declaration read; the companion stays masked in that response.
            assertTrue(limited["rooms"][0]["occupants"][1]["fullName"].isNull)
            val seated = call(get("$base/bookings/$id"), owner)
            val residentIds = seated["rooms"][0]["occupants"].map { it["id"].asText() }
            assertEquals(2, residentIds.size)
            assertEquals(
                setOf("Actual Resident Parent", "Actual Resident Newborn"),
                seated["rooms"][0]["occupants"]
                    .map {
                        it["fullName"].asText()
                    }.toSet(),
            )
            assertTrue(seated["rooms"][0]["occupants"].all { it["guestId"].asText() != before["booker"]["guestId"].asText() })
            assertEquals("$arrived", seated["rooms"][0]["checkedInAt"].asText())
            assertNotEquals(seated["checkIn"], seated["rooms"][0]["checkedInAt"])
            assertTrue(seated["rooms"][0]["checkedOutAt"].isNull)
            val reservation = seated["rooms"][0]["reservationId"].asText()

            fun identity(identityId: String) = call(get("/api/guest/accommodations/hotel-a/identities/$identityId"), owner)
            val captured = residentIds.associateWith(::identity)
            for ((identityId, value) in captured) {
                val expected = if (value["person"]["fullName"].asText() == newborn["fullName"]) newborn else adult
                assertEquals(id, value["bookingId"].asText())
                assertEquals(reservation, value["reservationId"].asText())
                assertEquals(expected["gender"], value["gender"].asText())
                assertEquals("VN", value["nationality"].asText())
                for (field in listOf("fullName", "dateOfBirth", "documentType", "documentNumber", "stayPurpose")) {
                    assertEquals(expected[field], value["person"][field].asText(), "$identityId $field")
                }
                call(get("/api/guest/accommodations/hotel-b/identities/$identityId"), owner, expected = 404)
            }

            clock.now = arrived.plus(Duration.ofHours(1))
            relogin()
            val movedAt = clock.now
            val moved =
                call(
                    post("$base/bookings/$id/rooms/$bookingRoom/move"),
                    clerk,
                    mapOf(
                        "roomId" to "r102",
                        "reason" to "Family room maintenance",
                    ),
                )
            assertEquals("102", moved["rooms"][0]["roomCode"].asText())
            assertEquals(reservation, moved["rooms"][0]["reservationId"].asText())
            assertEquals(residentIds, moved["rooms"][0]["occupants"].map { it["id"].asText() })
            assertEquals("$arrived", moved["rooms"][0]["checkedInAt"].asText())
            assertTrue(moved["rooms"][0]["checkedOutAt"].isNull)

            clock.now = movedAt.plus(Duration.ofHours(1))
            relogin()
            val departed = clock.now
            step(id, "initiate")
            step(id, "charges", emptyMap())
            val balance = call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong()
            val paid =
                call(
                    post(
                        "/api/billing/accommodations/hotel-a/bookings/$id/receivable-transfers",
                    ).header("Idempotency-Key", "separate-debtor-$id"),
                    owner,
                    mapOf("amount" to balance, "partyName" to "Company Pays Separately"),
                    201,
                )
            assertEquals("DIRECT_BILL", paid["payment"]["method"].asText())
            val debt = paid["payment"]["debtId"].asText()
            val responsibleParty =
                call(
                    get("/api/finance/accommodations/hotel-a/debts"),
                    owner,
                )["items"].single { it["id"].asText() == debt }
            assertEquals("Company Pays Separately", responsibleParty["partyName"].asText())
            step(id, "key-returned")
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            val closed = call(get("$base/bookings/$id"), owner)
            assertEquals(before["booker"], closed["booker"])
            // Finalize closes the booking's effective period too; the original proposal was not an actual departure.
            assertEquals("$departed", closed["checkOut"].asText())
            assertEquals("$departed", closed["rooms"][0]["checkedOutAt"].asText())
            assertNotEquals(before["checkOut"], closed["rooms"][0]["checkedOutAt"])
            for ((identityId, original) in captured) {
                val retained = identity(identityId)
                for (field in listOf("id", "bookingId", "reservationId", "gender", "nationality", "person")) {
                    assertEquals(original[field], retained[field], "$identityId retained $field")
                }
            }
            assertEquals(2, closed["rooms"][0]["occupants"].size())

            val chart = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-26"), owner)
            assertEquals("101", chart["rooms"].first { it["roomId"].asText() == "r101" }["roomCode"].asText())
            assertEquals("102", chart["rooms"].first { it["roomId"].asText() == "r102" }["roomCode"].asText())

            fun segment(roomId: String) =
                chart["rooms"].first { it["roomId"].asText() == roomId }["segments"].single {
                    it["bookingRoomId"].asText() ==
                        bookingRoom
                }
            assertEquals("$arrived", segment("r101")["checkIn"].asText())
            assertEquals("$movedAt", segment("r101")["checkOut"].asText())
            assertEquals("$movedAt", segment("r102")["checkIn"].asText())
            assertEquals("$departed", segment("r102")["checkOut"].asText())
            assertEquals(1, count("select count(*) from booking_history where booking_id='$id' and action='room_moved'"))
        }

        @Test fun `the mode a group declared cuts its folios at the first check-in and a later declaration changes nothing`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val first = group(mode = "SEPARATE")
            val late = group(person("Le Van Tam", "012345678903"), mode = "SHARED_ALL")
            val billing = "/api/billing/accommodations/hotel-a"
            val seat = { room: String, declared: DeclaredGroup ->
                mapOf("people" to listOf(mapOf("identityId" to declared.identities[0])), "checkinGroupCode" to declared.code)
                    .let { checkIn(id, row(id, room), it) }
            }
            assertEquals(1, count("select count(*) from folios where booking_id='$id'"))
            seat("r101", first)
            assertEquals("SEPARATE", call(get("$billing/bookings/$id/folios"), owner)["mode"].asText())
            seat("r102", late)
            val after = call(get("$billing/bookings/$id/folios"), owner)
            assertEquals("SEPARATE", after["mode"].asText())
            assertEquals(2, after["folios"].size())
        }

        @Test fun `check-in seats a declared group and typed people and hands out the guest credential`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val group = group()

            // Strict, named input before anything is touched.
            assertEquals("people", checkIn(id, first, emptyMap(), 400)["params"]["field"].asText())
            assertEquals(
                "people[0].unexpected",
                checkIn(id, first, mapOf("people" to listOf(mapOf("unexpected" to 1))), 400)["params"]["field"].asText(),
            )
            val noCode = mapOf("people" to listOf(mapOf("identityId" to group.identities[0])))
            assertEquals("checkinGroupCode", checkIn(id, first, noCode, 400)["params"]["field"].asText())
            val noAge = mapOf("people" to listOf(person("Le Van Tam", "012345678909") - "ageGroup"))
            assertEquals("people[0].ageGroup", checkIn(id, first, noAge, 400)["params"]["field"].asText())
            val stranger = mapOf("people" to listOf(mapOf("identityId" to "nope")), "checkinGroupCode" to group.code)
            assertEquals("people[0].identityId", checkIn(id, first, stranger, 400)["params"]["field"].asText())
            val dirty = mapOf("roomId" to "r103", "people" to listOf(person("Le Van Tam", "012345678909")))
            assertEquals("BOOKING_ROOM_NOT_READY", checkIn(id, first, dirty, 409)["code"].asText())

            val response =
                checkIn(
                    id,
                    first,
                    mapOf(
                        "people" to group.identities.map { mapOf("identityId" to it) },
                        "checkinGroupCode" to group.code,
                    ),
                )
            assertEquals("no-store", cacheControl)
            val credential = response["guestCredential"]
            assertTrue(credential["accessToken"].asText().isNotBlank())
            assertTrue(credential["guestUrl"].asText().startsWith("https://guest.example.test/"))
            assertFalse(credential.has("qrPngBase64"))
            assertEquals(first, credential["reservationId"].asText())
            val checkedIn = response["booking"]
            assertEquals("CHECKED_IN", checkedIn["status"].asText())
            assertEquals("$START", checkedIn["checkedInAt"].asText())
            val room = checkedIn["rooms"].first { it["id"].asText() == first }
            assertEquals("IN_HOUSE", room["status"].asText())
            assertEquals(2, room["occupants"].size())
            assertTrue(room["occupants"][0]["isPrimary"].asBoolean())
            assertEquals("Nguyen Thi Lan", room["occupants"][0]["fullName"].asText())
            val reservation = room["reservationId"].asText()
            assertEquals("r101", jdbc.queryForObject("select room_id from reservations where id = ?", String::class.java, reservation))
            assertEquals(
                CHECK_OUT,
                jdbc.queryForObject("select expires_at from reservations where id = ?", Timestamp::class.java, reservation)!!.toInstant(),
            )
            // Every declared person is seated, so the group is used by this booking.
            assertEquals(
                "USED",
                jdbc.queryForObject("select status from guest_checkin_groups where code = ?", String::class.java, group.code),
            )
            // Checked in at the standard check-in time: no early check-in surcharge.
            assertEquals(0, count("select count(*) from folio_charges where type = 'SURCHARGE'"))

            // A person already in a room of the booking, a room over capacity, a room already checked in.
            val again = mapOf("people" to listOf(mapOf("identityId" to group.identities[1])), "checkinGroupCode" to group.code)
            val duplicate = checkIn(id, second, again, 409)
            assertEquals("BOOKING_GUEST_ALREADY_ASSIGNED", duplicate["code"].asText())
            assertEquals(first, duplicate["params"]["bookingRoomId"].asText())
            val crowd = listOf("An", "Binh", "Cuong").mapIndexed { i, name -> person("Pham Van $name", "09876543210$i") }
            val capacity = checkIn(id, second, mapOf("people" to crowd), 409)
            assertEquals("BOOKING_ROOM_CAPACITY_EXCEEDED", capacity["code"].asText())
            assertEquals(0, count("select count(*) from guest_common where booking_id = '$id' and checkin_group_id is null"))
            val twice = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            assertEquals("BOOKING_INVALID_STATE", checkIn(id, first, twice, 409)["code"].asText())

            // CI-02: the birth date decides: a six-year-old typed as an adult and a 13-year-old typed as a child are refused.
            val misaged = mapOf("people" to listOf(person("Le Van Tam", "012345678909"), person("Le Be Na", null, "2020-03-04", "ADULT")))
            assertEquals("people[1].ageGroup", checkIn(id, second, misaged, 400)["params"]["field"].asText())
            val teen = mapOf("people" to listOf(person("Le Van Tam", "012345678909"), person("Le Van Teen", null, "2013-01-01", "CHILD")))
            assertEquals("people[1].ageGroup", checkIn(id, second, teen, 400)["params"]["field"].asText())
            val typed = mapOf("people" to listOf(person("Le Van Tam", "012345678909"), person("Le Be Na", null, "2020-03-04", "CHILD")))
            val both = checkIn(id, second, typed)["booking"]
            val secondRoom = both["rooms"].first { it["id"].asText() == second }
            assertEquals("IN_HOUSE", secondRoom["status"].asText())
            assertEquals("Le Van Tam", secondRoom["occupants"][0]["fullName"].asText())
            assertEquals("CHILD", secondRoom["occupants"][1]["ageGroup"].asText())
            // A companion without a guest profile shows its checked-in name, to identity readers only.
            assertTrue(secondRoom["occupants"][1]["guestId"].isNull)
            assertTrue(secondRoom["occupants"][1]["fullName"].isNull)

            fun companion(token: String) =
                call(get("$base/bookings/$id"), token)["rooms"].first { it["id"].asText() == second }["occupants"][1]["fullName"]
            assertEquals("Le Be Na", companion(owner).asText())
            staff("reader", listOf("booking.booking.read", "guest.identity.read"))
            assertEquals("Le Be Na", companion(login("STAFF", "reader@example.test", "hotel-a")).asText())
            assertTrue(companion(viewer).isNull)
            assertTrue(companion(clerk).isNull)
            assertEquals("$START", both["checkedInAt"].asText())
            assertEquals(2, count("select count(*) from reservations"))
            // Each room checked in hands its guest QR to the clerk who checked it in, and to nobody else; the hand-over
            // names the stay and never carries the guest credential.
            val handOvers =
                jdbc.queryForList(
                    "select staff_id, event_id, params::text as params, title, body from notifications " +
                        "where kind = 'GUEST_QR_READY' order by params->>'roomCode'",
                )
            val secondStay = secondRoom["reservationId"].asText()
            assertEquals(listOf("clerk", "clerk"), handOvers.map { it["staff_id"] })
            assertEquals(
                listOf("guest-qr:$reservation:${START.toEpochMilli()}", "guest-qr:$secondStay:${START.toEpochMilli()}"),
                handOvers.map { it["event_id"] },
            )
            assertEquals(
                listOf(
                    mapOf("reservationId" to reservation, "bookingId" to id, "roomCode" to "101", "guestName" to "Nguyen Thi Lan"),
                    mapOf("reservationId" to secondStay, "bookingId" to id, "roomCode" to "102", "guestName" to "Le Van Tam"),
                ),
                handOvers.map { json.readValue(it["params"] as String, Map::class.java) },
            )
            for (handOver in handOvers) {
                val shipped = "${handOver["params"]} ${handOver["title"]} ${handOver["body"]}"
                assertFalse(shipped.contains(credential["accessToken"].asText()) || shipped.contains("guest.example.test"), shipped)
            }
            // The Extension leaves the phone-only hand-over out of its inbox, its badge and its read-all.
            val inbox = "/api/notification/accommodations/hotel-a/notifications"

            fun kinds(query: String) = call(get("$inbox$query"), clerk)["items"].map { it["kind"].asText() }
            assertEquals(2, kinds("").count { it == "GUEST_QR_READY" })
            assertEquals(emptyList<String>(), kinds("?excludeKinds=GUEST_QR_READY").filter { it == "GUEST_QR_READY" })
            val unread = call(get("$inbox/unread-count"), clerk)["count"].asInt()
            assertEquals(unread - 2, call(get("$inbox/unread-count?excludeKinds=GUEST_QR_READY"), clerk)["count"].asInt())
            call(post("$inbox/read-all?excludeKinds=GUEST_QR_READY"), clerk)
            assertEquals(2, call(get("$inbox/unread-count"), clerk)["count"].asInt())
            call(get("$inbox?excludeKinds=NOT_A_KIND"), clerk, expected = 400)

            val history = jdbc.queryForList("select action, detail::text as detail from booking_history where booking_id = ?", id)
            assertEquals(2, history.count { it["action"] == "room_checked_in" })
            for (row in history) {
                val detail = row["detail"] as String
                assertFalse(detail.contains("Nguyen") || detail.contains("Le Van") || detail.contains("0123456789"), detail)
            }
        }

        @Test fun `a staff member who may not issue guest QRs checks in without a QR hand-over`() {
            staff("porter", CLERK_PERMISSIONS - "reservation.qr.generate")
            val porter = login("STAFF", "porter@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101"))
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            call(post("$base/bookings/$id/rooms/${room(id)}/check-in"), porter, people)
            assertEquals("IN_HOUSE", call(get("$base/bookings/$id"), owner)["rooms"][0]["status"].asText())
            assertEquals(0, count("select count(*) from notifications where kind = 'GUEST_QR_READY'"))
        }

        @Test fun `every room of an early group pays its own auto-applied surcharge once`() {
            surchargePolicy(autoApply = true)
            val id = booking(rooms = listOf("r101", "r102"), checkIn = START.plus(Duration.ofHours(3)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            // The default standard check-in, 14:00: arriving at 10:00 is four hours early.
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val early =
                jdbc.queryForList(
                    "select amount, ref_id from folio_charges where type = 'SURCHARGE' and ref_type = 'EARLY_CHECK_IN'",
                )
            assertEquals(1, early.size)
            assertTrue((early[0]["amount"] as Long) > 0)
            assertEquals(first, early[0]["ref_id"])
            // B78 (BK26-0042): the booking is CHECKED_IN now, yet the room still pending is quoted and pays its own.
            assertFalse(call(get("$base/bookings/$id/rooms/$first/early-check-in"), owner)["applicable"].asBoolean())
            clock.now = START.plus(Duration.ofMinutes(10))
            relogin()
            val pending = call(get("$base/bookings/$id/rooms/$second/early-check-in"), owner)
            assertTrue(pending["applicable"].asBoolean())
            assertEquals("HALF_DAY", pending["tier"].asText())
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            val charged =
                jdbc.queryForList(
                    "select amount, ref_id from folio_charges where type = 'SURCHARGE' and ref_type = 'EARLY_CHECK_IN' order by ref_id",
                )
            assertEquals(
                listOf(first, second).sorted().map { it to pending["amount"].asLong() },
                charged.map { it["ref_id"] to it["amount"] as Long },
            )
        }

        @Test fun `a group walk-in confirms the sum of its rooms' early surcharges once`() {
            surchargePolicy(autoApply = false)
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            val group = group()
            val walkIn =
                mapOf(
                    "bookerGuestId" to "guest-hotel-a",
                    "checkOut" to "$CHECK_OUT",
                    "checkinGroupCode" to group.code,
                    "rooms" to
                        listOf("r101", "r102").mapIndexed { index, room ->
                            mapOf("roomId" to room, "people" to listOf(mapOf("identityId" to group.identities[index])))
                        },
                )
            // 10:00 against the 14:00 standard check-in: each room owes half a night (250,000), the clerk confirms both.
            val asked = call(post("$base/bookings/walk-in/check-in"), owner, walkIn, 409)
            assertEquals("BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED", asked["code"].asText())
            assertEquals(500_000, asked["params"]["amount"].asLong())
            assertEquals("2026-09-25T07:00:00Z", asked["params"]["scheduledCheckIn"].asText())
            assertEquals(240, asked["params"]["earlyMinutes"].asLong())
            // Nothing was kept, and a clerk who may not see money is asked without the amount.
            assertEquals(0, count("select count(*) from bookings"))
            val blind = call(post("$base/bookings/walk-in/check-in"), clerk, walkIn, 409)
            assertTrue(blind["params"]["amount"]?.isNull ?: true)
            assertEquals(240, blind["params"]["earlyMinutes"].asLong())
            val received = call(post("$base/bookings/walk-in/check-in"), owner, walkIn + ("applyEarlySurcharge" to true), 201)
            val id = received["id"].asText()
            val rows = listOf(row(id, "r101"), row(id, "r102")).sorted()
            assertEquals(
                rows.map { it to 250_000L },
                jdbc
                    .queryForList(
                        "select amount, ref_id from folio_charges where ref_type = 'EARLY_CHECK_IN' order by ref_id",
                    ).map { it["ref_id"] to it["amount"] as Long },
            )
        }

        @Test fun `a walk-in sells the hour and overnight plans the desk picks`() {
            surchargePolicy(autoApply = false)
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            val group = group()

            fun walkIn(
                room: String,
                identity: String,
                checkOut: Instant,
                plan: String,
            ) = mapOf(
                "bookerGuestId" to "guest-hotel-a",
                "checkOut" to "$checkOut",
                "checkinGroupCode" to group.code,
                "ratePlan" to plan,
                "rooms" to listOf(mapOf("roomId" to room, "people" to listOf(mapOf("identityId" to identity)))),
            )
            val manual = "$base/bookings/walk-in"
            val bad =
                call(
                    post(manual),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkOut" to "$CHECK_OUT",
                        "rooms" to listOf(mapOf("roomId" to "r101")),
                        "ratePlan" to "WEEK",
                    ),
                    400,
                )
            assertEquals("ratePlan", bad["params"]["field"].asText())
            // 10:00 is outside the 22:00-12:00 overnight window: pricing refuses it as for any booking.
            val day =
                call(
                    post(manual),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkOut" to "$CHECK_OUT",
                        "rooms" to listOf(mapOf("roomId" to "r101")),
                        "ratePlan" to "OVERNIGHT",
                    ),
                    400,
                )
            assertEquals("PRICING_OVERNIGHT_OUT_OF_WINDOW", day["code"].asText())
            assertEquals(0, count("select count(*) from bookings"))

            // Three hours the same day: the HOUR package (100,000 + 2 x 50,000), not a day, and no early check-in.
            val hour =
                call(
                    post("$base/bookings/walk-in/check-in"),
                    owner,
                    walkIn("r101", group.identities[0], START.plus(Duration.ofHours(3)), "HOUR"),
                    201,
                )
            assertEquals("HOUR", hour["rooms"][0]["ratePlan"].asText())
            assertEquals(200_000, hour["rooms"][0]["roomTotal"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'EARLY_CHECK_IN'"))

            // 22:30 to 11:00 the next day: one overnight night.
            clock.now = Instant.parse("2026-09-25T15:30:00Z")
            relogin()
            val night =
                call(
                    post("$base/bookings/walk-in/check-in"),
                    owner,
                    walkIn("r102", group.identities[1], Instant.parse("2026-09-26T04:00:00Z"), "OVERNIGHT"),
                    201,
                )
            assertEquals("OVERNIGHT", night["rooms"][0]["ratePlan"].asText())
            assertEquals(300_000, night["rooms"][0]["roomTotal"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'EARLY_CHECK_IN'"))
        }

        @Test fun `a walk-in after midnight before the business day closes is the previous night, not early`() {
            surchargePolicy(autoApply = false)
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            val group = group()
            // 02:00 local on 26 September: the business day of the 25th closes at 06:00 (finance.cash_shift_mode).
            clock.now = Instant.parse("2026-09-25T19:00:00Z")
            relogin()
            val received =
                call(
                    post("$base/bookings/walk-in/check-in"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkOut" to "2026-09-27T05:00:00Z",
                        "checkinGroupCode" to group.code,
                        "rooms" to listOf(mapOf("roomId" to "r101", "people" to listOf(mapOf("identityId" to group.identities[0])))),
                    ),
                    201,
                )
            val id = received["id"].asText()
            // The nights of the 25th and the 26th, no early check-in surcharge.
            assertEquals(1_000_000, call(get("$base/bookings/$id"), owner)["rooms"][0]["roomTotal"].asLong())
            assertEquals(
                listOf("2026-09-25", "2026-09-26"),
                jdbc
                    .queryForList(
                        "select d->>'date' as date from reservations r, jsonb_array_elements(r.priced_dates) d where r.booking_id = ?",
                        id,
                    ).map { it["date"] },
            )
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'EARLY_CHECK_IN'"))
            val reportPath = "/api/reporting/accommodations/hotel-a/reports"
            val previous = call(get("$reportPath/occupancy?from=2026-09-25&to=2026-09-25"), owner)
            assertEquals(1, previous["totals"]["sold"].asInt())
            assertEquals(500_000, previous["totals"]["roomRevenue"].asLong())
            val types = call(get("$reportPath/by-room-type?from=2026-09-25&to=2026-09-25"), owner)["rows"]
            assertEquals(500_000, types.sumOf { it["revenue"].asLong() })
            val previousDate = LocalDate.parse("2026-09-25")
            val revenue =
                stayRevenue.execute(
                    com.diid.stayflow.booking.application.query
                        .OccupancyFactsQuery("hotel-a", previousDate, previousDate),
                )
            assertEquals(500_000, revenue.filter { it.bookingId == id && it.date == previousDate }.sumOf { it.amount })
            val outside = call(get("$reportPath/occupancy?from=2026-09-24&to=2026-09-24"), owner)
            assertEquals(0, outside["totals"]["sold"].asInt())
        }

        @Test fun `check-in opens on the arrival date in the accommodation's time zone`() {
            // Tomorrow 10:00 local: refused today, open from local midnight as an early check-in.
            val id = booking(rooms = listOf("r101"), checkIn = CHECK_OUT, checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            // B87: before the arrival date the early check-in quote does not apply either.
            val notYet = call(get("$base/bookings/$id/rooms/${row(id, "r101")}/early-check-in"), owner)
            assertEquals(listOf("false", "NONE", "0"), listOf("applicable", "tier", "amount").map { notYet[it].asText() })
            assertTrue(notYet["scheduledCheckIn"].isNull)
            val refused = checkIn(id, row(id, "r101"), people, 409)
            assertEquals("BOOKING_INVALID_STATE", refused["code"].asText())
            assertEquals("BEFORE_ARRIVAL", refused["params"]["reason"].asText())
            assertEquals("2026-09-26", refused["params"]["arrivalDate"].asText())
            assertEquals("READY", roomStatus("r101"))
            assertEquals("CONFIRMED", call(get("$base/bookings/$id"), owner)["status"].asText())
            clock.now = Instant.parse("2026-09-25T17:00:00Z")
            relogin()
            // Ten hours before the standard check-in, so the clerk takes the early check-in surcharge.
            assertTrue(call(get("$base/bookings/$id/rooms/${row(id, "r101")}/early-check-in"), owner)["applicable"].asBoolean())
            assertEquals("BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED", checkIn(id, row(id, "r101"), people, 409)["code"].asText())
            checkIn(id, row(id, "r101"), people + ("applyEarlySurcharge" to true))
            assertEquals("CHECKED_IN", call(get("$base/bookings/$id"), owner)["status"].asText())
        }

        @Test fun `an early check-in surcharge is quoted first, then applied or waived by someone who may`() {
            surchargePolicy(autoApply = false)
            // Booked for the default standard check-in, 14:00.
            val standard = START.plus(Duration.ofHours(4))
            val id = booking(rooms = listOf("r101"), checkIn = standard)
            val row = row(id, "r101")
            val quote = "$base/bookings/$id/rooms/$row/early-check-in"
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            // The default standard check-in, 14:00. At 12:00: two hours early, 15 minutes grace, 30-minute blocks of
            // 100 000 per hour.
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            clock.now = START.plus(Duration.ofHours(2))
            relogin()
            val owed = call(get(quote), owner)
            assertEquals(
                listOf("HOURLY", "$standard", "120", "200000"),
                listOf("tier", "scheduledCheckIn", "earlyMinutes", "amount").map {
                    owed[it].asText()
                },
            )
            assertFalse(owed["autoApplyToFolio"].asBoolean())
            assertTrue(owed["applicable"].asBoolean())
            // A clerk without billing.folio.read sees that a surcharge is due, not its amount.
            val blind = call(get(quote), clerk)
            assertEquals("HOURLY", blind["tier"].asText())
            assertTrue(blind["amount"].isNull)
            call(get(quote), viewer, expected = 403)

            // Nobody checks in early without deciding; only a folio reader may waive it.
            val undecided = checkIn(id, row, people, 409)
            assertEquals("BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED", undecided["code"].asText())
            assertTrue(undecided["params"]?.get("amount")?.isNull ?: true)
            assertEquals("$standard", undecided["params"]["scheduledCheckIn"].asText())
            assertEquals(120, undecided["params"]["earlyMinutes"].asLong())
            assertEquals("BOOKING_FORBIDDEN", checkIn(id, row, people + ("applyEarlySurcharge" to false), 403)["code"].asText())
            assertEquals(200_000, call(post("$base/bookings/$id/rooms/$row/check-in"), owner, people, 409)["params"]["amount"].asLong())
            assertEquals("CONFIRMED", call(get("$base/bookings/$id"), owner)["status"].asText())
            call(post("$base/bookings/$id/rooms/$row/check-in"), owner, people + ("applyEarlySurcharge" to false))
            assertEquals(0, count("select count(*) from folio_charges where type = 'SURCHARGE'"))
            // An owner has no staff inbox: their check-in hands no QR over.
            assertEquals(0, count("select count(*) from notifications where kind = 'GUEST_QR_READY'"))

            // A second booking: the clerk applies it and the folio carries it once, tied to the booking room.
            val other = booking(rooms = listOf("r102"), checkIn = standard)
            checkIn(
                other,
                row(other, "r102"),
                mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))) + ("applyEarlySurcharge" to true),
            )
            val early =
                jdbc.queryForList(
                    "select amount, ref_id from folio_charges where type = 'SURCHARGE' and ref_type = 'EARLY_CHECK_IN'",
                )
            assertEquals(listOf(200_000L to row(other, "r102")), early.map { it["amount"] as Long to it["ref_id"] })
            // Checked in, the quote is gone.
            val gone = call(get(quote), owner)
            assertEquals("NONE", gone["tier"].asText())
            assertFalse(gone["applicable"].asBoolean())
        }

        @Test fun `an early check-in costs at most one night however early the guest arrives`() {
            surchargePolicy(autoApply = true)
            // Arrival date 26 September; the guest arrives at 00:30 that day, 9.5 hours before the standard check-in.
            val id = booking(rooms = listOf("r101"), checkIn = CHECK_OUT, checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            clock.now = Instant.parse("2026-09-25T17:30:00Z")
            relogin()
            val quote = call(get("$base/bookings/$id/rooms/${row(id, "r101")}/early-check-in"), owner)
            assertEquals("FULL_DAY", quote["tier"].asText())
            val night = call(get("$base/bookings/$id"), owner)["rooms"][0]["roomTotal"].asLong()
            assertEquals(night, quote["amount"].asLong())
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(night, jdbc.queryForObject("select amount from folio_charges where ref_type = 'EARLY_CHECK_IN'", Long::class.java))
        }

        @Test fun `day stays are surcharged from the standard times unless the booking leaves later`() {
            surchargePolicy(autoApply = true)
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            // Booked 13:00 to 15:00 the next day against the standard 14:00 and 12:00: one hour early, not late at 15:00.
            val id =
                booking(rooms = listOf("r101"), checkIn = START.plus(Duration.ofHours(3)), checkOut = CHECK_OUT.plus(Duration.ofHours(5)))
            clock.now = START.plus(Duration.ofHours(3))
            relogin()
            val early = call(get("$base/bookings/$id/rooms/${row(id, "r101")}/early-check-in"), owner)
            assertEquals(listOf("HOURLY", "60"), listOf("tier", "earlyMinutes").map { early[it].asText() })
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(1, count("select count(*) from folio_charges where ref_type = 'EARLY_CHECK_IN'"))
            clock.now = CHECK_OUT.plus(Duration.ofHours(5))
            relogin()
            assertEquals("NONE", call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]["tier"].asText())
        }

        @Test fun `an early check-in needs a free room of its type until the booked check-in`() {
            // r101, r102 and r103 are bookable (r104 is in maintenance); three unassigned rows fill them 11:00-15:00.
            val booked = START.plus(Duration.ofHours(6))
            val id = booking(rooms = listOf("r101"), checkIn = booked, checkOut = CHECK_OUT)
            call(
                post("$base/bookings"),
                clerk,
                body(List(3) { mapOf("roomTypeId" to "type-hotel-a") }, CHECK_IN, START.plus(Duration.ofHours(5))),
                201,
            )
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            // r101 itself is free, but the type has no room left before 16:00.
            val full = checkIn(id, row(id, "r101"), people, 409)
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", full["code"].asText())
            assertEquals("type-hotel-a", full["params"]["roomTypeId"].asText())
            assertEquals("CONFIRMED", call(get("$base/bookings/$id"), owner)["status"].asText())
            assertEquals("READY", roomStatus("r101"))
            // After the other stays end the same early check-in fits.
            clock.now = START.plus(Duration.ofHours(5))
            relogin()
            checkIn(id, row(id, "r101"), people)
            assertEquals("CHECKED_IN", call(get("$base/bookings/$id"), owner)["status"].asText())
        }

        @Test fun `an in-house booking extends past its voucher's expiry and deactivation and keeps the discount`() {
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,valid_to,created_at,updated_at) " +
                    "values ('v-ten','hotel-a','TEN','PERCENT',10,?,now(),now())",
                Timestamp.from(CHECK_OUT),
            )
            val body = body(listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101")), CHECK_IN, CHECK_OUT)
            val id = call(post("$base/bookings"), clerk, body + ("voucherCode" to "TEN"), 201)["id"].asText()
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            // The stay overruns: the voucher has expired and the owner has switched it off.
            clock.now = CHECK_OUT.plus(Duration.ofHours(2))
            relogin()
            jdbc.update("update vouchers set is_active = false where id = 'v-ten'")
            val version = call(get("$base/bookings/$id"), owner)["version"].asLong()
            edit(id, version, mapOf("checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1))}"))
            val priced = call(get("$base/bookings/$id"), owner)
            val rooms = priced["roomsTotal"].asLong()
            assertEquals("TEN", priced["voucherCode"].asText())
            assertEquals(rooms - rooms / 10, priced["folio"]["total"].asLong())
        }

        @Test fun `an in-house extension keeps the nights already priced and prices only the added night`() {
            val id = booking(rooms = listOf("r101"))
            val row = row(id, "r101")
            checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            // A festival season is added after the stay was sold; it covers the night already priced and the added one.
            jdbc.update(
                "insert into seasonal_price_rules(id,accommodation_id,name,room_type_id,from_date,to_date,delta_pct,is_active," +
                    "created_at,updated_at) values ('festival','hotel-a','Festival',null,'2026-09-25','2026-09-26',50,true,now(),now())",
            )
            val before = call(get("$base/bookings/$id"), owner)
            assertEquals(500_000, before["roomsTotal"].asLong())
            edit(id, before["version"].asLong(), mapOf("checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1))}"))
            val extended = call(get("$base/bookings/$id"), owner)
            assertEquals(1_250_000, extended["rooms"][0]["roomTotal"].asLong())
            assertEquals(1_000_000, extended["rooms"][0]["baseAmount"].asLong())
            assertEquals(1_250_000, extended["folio"]["total"].asLong())
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-26", "amount": 750000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, row),
            )
            // A later departure on the new check-out date adds no night.
            edit(id, extended["version"].asLong(), mapOf("checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1)).plus(Duration.ofHours(3))}"))
            assertEquals(1_250_000, call(get("$base/bookings/$id"), owner)["roomsTotal"].asLong())
        }

        @Test fun `an in-house booking extends its stay and changes only its pending rooms`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val stay = checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["booking"]
            val reservation = stay["rooms"].first { it["id"].asText() == first }["reservationId"].asText()
            val before = call(get("$base/bookings/$id"), owner)
            val version = before["version"].asLong()

            assertEquals("checkIn", edit(id, version, mapOf("checkIn" to "${CHECK_IN.plusSeconds(60)}"), 409)["params"]["field"].asText())
            assertEquals("voucherCode", edit(id, version, mapOf("voucherCode" to "TEN"), 409)["params"]["field"].asText())
            val moved = listOf(mapOf("bookingRoomId" to first, "roomId" to "r103"), mapOf("bookingRoomId" to second))
            assertEquals(first, edit(id, version, mapOf("rooms" to moved), 409)["params"]["bookingRoomId"].asText())
            val added = listOf(mapOf("bookingRoomId" to first), mapOf("bookingRoomId" to second), mapOf("roomTypeId" to "type-hotel-a"))
            assertEquals("rooms[2]", edit(id, version, mapOf("rooms" to added), 409)["params"]["field"].asText())
            val earlier = mapOf("checkOut" to "${CHECK_OUT.minusSeconds(3600)}")
            assertEquals("checkOut", edit(id, version, earlier, 400)["params"]["field"].asText())

            // Another guest arrives in r101 two days later: one more night fits, two do not.
            val later =
                booking(rooms = listOf("r101"), checkIn = CHECK_OUT.plus(Duration.ofDays(1)), checkOut = CHECK_OUT.plus(Duration.ofDays(3)))
            val blocked = edit(id, version, mapOf("checkOut" to "${CHECK_OUT.plus(Duration.ofDays(2))}"), 409)
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", blocked["code"].asText())
            assertEquals("r101", blocked["params"]["roomId"].asText())

            val newOut = CHECK_OUT.plus(Duration.ofDays(1))
            val repeat = listOf(mapOf("bookingRoomId" to first, "roomId" to "r101"), mapOf("bookingRoomId" to second, "roomId" to "r103"))
            val extended = edit(id, version, mapOf("checkOut" to "$newOut", "note" to "Late flight", "rooms" to repeat))
            assertEquals("$newOut", extended["checkOut"].asText())
            assertEquals("Late flight", extended["note"].asText())
            assertEquals("r103", extended["rooms"].first { it["id"].asText() == second }["roomId"].asText())
            // The clerk lacks billing.folio.read, so its write response carries no money either (decision I9).
            assertTrue(extended["folio"].isNull)
            assertTrue(extended["roomsTotal"].isNull)
            val priced = call(get("$base/bookings/$id"), owner)
            assertTrue(priced["roomsTotal"].asLong() > before["roomsTotal"].asLong())
            assertEquals(priced["roomsTotal"].asLong(), priced["folio"]["total"].asLong())
            assertEquals(
                newOut,
                jdbc.queryForObject("select expires_at from reservations where id = ?", Timestamp::class.java, reservation)!!.toInstant(),
            )
            // A PENDING row can still be dropped; the note alone changes without a re-quote.
            val dropped = edit(id, extended["version"].asLong(), mapOf("rooms" to listOf(mapOf("bookingRoomId" to first))))
            assertEquals("CANCELLED", dropped["rooms"].first { it["id"].asText() == second }["status"].asText())
            assertEquals("x", edit(id, dropped["version"].asLong(), mapOf("note" to "x"))["note"].asText())
            assertEquals("CONFIRMED", call(get("$base/bookings/$later"), owner)["status"].asText())
            // Nothing was paid for r103, so dropping it leaves only the kept rooms on the folio.
            val charged = call(get("$base/bookings/$id"), owner)
            assertEquals(charged["roomsTotal"].asLong(), charged["folio"]["total"].asLong())
        }

        @Test fun `a room still pending when the arrival's business day closes keeps its share of the money paid and frees its room`() {
            // Two nights of 1,000,000 per room with a 10% voucher that needs both rooms.
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,min_spend,created_at,updated_at) " +
                    "values ('v-ten','hotel-a','TEN','PERCENT',10,2000000,now(),now())",
            )
            val checkOut = CHECK_IN.plus(Duration.ofHours(47))
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, checkOut) + ("voucherCode" to "TEN"), 201)["id"].asText()
            assertEquals(1_800_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            val second = row(id, "r102")
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            pay(id, 600_000)

            // The business day of 25 September closes at 06:00 on the 26th, local time.
            clock.now = Instant.parse("2026-09-25T23:00:00Z").minusSeconds(1)
            assertEquals(0, markNoShows.execute())
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            assertEquals(0, markNoShows.execute())
            relogin()
            val after = call(get("$base/bookings/$id"), owner)
            assertEquals("CHECKED_IN", after["status"].asText())
            assertEquals("NO_SHOW", after["rooms"].first { it["id"].asText() == second }["status"].asText())
            // r102 loses its voucher share, r101 keeps its own though it is below the minimum, and half of what was paid stays.
            assertEquals(1_000_000, after["roomsTotal"].asLong())
            assertEquals(1_200_000, after["folio"]["total"].asLong())
            assertEquals("OPEN", after["folio"]["status"].asText())
            assertEquals(
                "Phí không đến",
                jdbc.queryForObject("select description from folio_charges where type = 'CANCELLATION_FEE'", String::class.java),
            )
            assertEquals(listOf("created", "room_checked_in", "room_no_show"), actions(id))
            val detail = jdbc.queryForObject("select detail::text from booking_history where action = 'room_no_show'", String::class.java)!!
            assertTrue(detail.contains(second) && detail.contains("300000"), detail)
            // r102 is free again for the rest of the stay.
            call(
                post("$base/bookings"),
                clerk,
                body(listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r102")), clock.now, checkOut),
                201,
            )
        }

        @Test fun `money paid for the room that stayed is not kept for the room that did not turn up`() {
            val checkOut = CHECK_IN.plus(Duration.ofHours(47))
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, checkOut), 201)["id"].asText()
            val first = row(id, "r101")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val folio = jdbc.queryForObject("select id from folios where booking_id = ?", String::class.java, id)
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments?reservationId=$first")
                    .header("Idempotency-Key", "own-room"),
                owner,
                mapOf("amount" to 1_000_000, "method" to "CARD"),
                201,
            )
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            relogin()
            val after = call(get("$base/bookings/$id"), owner)
            assertEquals(1_000_000, after["folio"]["total"].asLong())
            assertEquals(0, after["folio"]["balance"].asLong())
        }

        @Test fun `a stay priced again keeps a no-show room's voucher share lost until the room comes back`() {
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,min_spend,created_at,updated_at) " +
                    "values ('v-ten','hotel-a','TEN','PERCENT',10,2000000,now(),now())",
            )
            val checkOut = CHECK_IN.plus(Duration.ofHours(47))
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, checkOut) + ("voucherCode" to "TEN"), 201)["id"].asText()
            val second = row(id, "r102")
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            relogin()
            val noShow = call(get("$base/bookings/$id"), owner)
            assertEquals(900_000, noShow["folio"]["total"].asLong())

            // One more night takes the stay to 1,500,000, under the minimum alone; the room that left still counts.
            edit(id, noShow["version"].asLong(), mapOf("checkOut" to "${checkOut.plus(Duration.ofDays(1))}"))
            val longer = call(get("$base/bookings/$id"), owner)
            assertEquals(1_500_000, longer["roomsTotal"].asLong())
            assertEquals(1_350_000, longer["folio"]["total"].asLong())

            clock.now = Instant.parse("2026-09-26T01:00:00Z")
            relogin()
            val back = call(post("$base/bookings/$id/rooms/$second/reinstate"), owner)
            val total = back["roomsTotal"].asLong()
            assertEquals(total - (total + 5) / 10, back["folio"]["total"].asLong())
            assertEquals(0, count("select given_up_subtotal from voucher_redemptions"))
        }

        @Test fun `a pending room dropped while an in-house stay is extended loses its voucher share`() {
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,min_spend,created_at,updated_at) " +
                    "values ('v-fix','hotel-a','FIX','FIXED',300000,3000000,now(),now())",
            )
            val checkOut = CHECK_IN.plus(Duration.ofHours(47))
            val rooms = listOf("r101", "r102", "r103").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, checkOut) + ("voucherCode" to "FIX"), 201)["id"].asText()
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val current = call(get("$base/bookings/$id"), owner)
            val keep = listOf("r101", "r102").map { mapOf("bookingRoomId" to row(id, it), "roomId" to it) }
            edit(id, current["version"].asLong(), mapOf("checkOut" to "${checkOut.plus(Duration.ofDays(1))}", "rooms" to keep))
            val longer = call(get("$base/bookings/$id"), owner)
            assertEquals(3_000_000, longer["roomsTotal"].asLong())
            assertEquals(2_775_000, longer["folio"]["total"].asLong())
        }

        @Test fun `a no-show room of an in-house booking is reinstated on its business date and its money goes back on the stay`() {
            val checkOut = CHECK_IN.plus(Duration.ofHours(71))
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, checkOut), 201)["id"].asText()
            val second = row(id, "r102")
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            pay(id, 600_000)
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            val fees =
                "select count(*) from folio_charges c join folios f on f.id = c.folio_id where f.booking_id = '$id' " +
                    "and c.type = 'CANCELLATION_FEE'"
            assertEquals(1, count(fees))

            // 08:00 local on the 26th is still the business date r102 was marked no-show on.
            clock.now = Instant.parse("2026-09-26T01:00:00Z")
            relogin()
            val marked = call(get("$base/bookings/$id"), owner)
            assertFalse(marked["reinstatable"].asBoolean())
            assertEquals(
                mapOf(second to true),
                marked["rooms"].associate { it["id"].asText() to it["reinstatable"].asBoolean() }.filterValues { it },
            )
            val path = "$base/bookings/$id/rooms/$second/reinstate"
            call(post(path), viewer, expected = 403)
            // Giving the room's kept money back changes the folio.
            assertEquals("BOOKING_FORBIDDEN", call(post(path), clerk, expected = 403)["code"].asText())
            // r102 sold to someone else from now: nothing changes.
            val r102 = listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r102"))
            val other = call(post("$base/bookings"), clerk, body(r102, clock.now, checkOut), 201)["id"].asText()
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", call(post(path), owner, expected = 409)["code"].asText())
            assertEquals(
                "NO_SHOW",
                call(get("$base/bookings/$id"), owner)["rooms"].first { it["id"].asText() == second }["status"].asText(),
            )
            call(post("$base/bookings/$other/cancel"), owner, mapOf("reason" to "Guest cancelled"))

            val back = call(post(path), owner)
            assertEquals("CHECKED_IN", back["status"].asText())
            val reinstated = back["rooms"].first { it["id"].asText() == second }
            assertEquals("PENDING", reinstated["status"].asText())
            assertFalse(reinstated["reinstatable"].asBoolean())
            assertEquals(0, count(fees))
            assertEquals(back["roomsTotal"].asLong(), back["folio"]["total"].asLong())
            assertEquals(listOf("created", "room_checked_in", "room_no_show", "reinstated"), actions(id))
            val detail = jdbc.queryForObject("select detail::text from booking_history where action = 'reinstated'", String::class.java)!!
            assertTrue(detail.contains("\"bookingRoomId\": \"$second\"") && detail.contains("\"reversedFee\": 300000"), detail)
            // A repeat answers the booking unchanged.
            assertEquals("PENDING", call(post(path), owner)["rooms"].first { it["id"].asText() == second }["status"].asText())
            assertEquals(4, actions(id).size)

            // The room is expected from now on: no-show again only when the 26th closes, keeping its share again.
            assertEquals(0, markNoShows.execute())
            clock.now = Instant.parse("2026-09-26T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            assertEquals(1, count(fees))
            relogin()
            assertTrue(call(get("$base/bookings/$id"), owner)["rooms"].first { it["id"].asText() == second }["reinstatable"].asBoolean())
            // Once that business date closed too, it stays a no-show.
            clock.now = Instant.parse("2026-09-27T23:00:00Z")
            relogin()
            val closed = call(post(path), owner, expected = 409)
            assertEquals("BOOKING_INVALID_STATE", closed["code"].asText())
            assertEquals("REINSTATE_CLOSED", closed["params"]["reason"].asText())
        }

        @Test fun `rerating a reinstated room never adds nights before that room returned`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-deluxe','hotel-a','DLX','Deluxe',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values ('rate-deluxe','hotel-a','type-deluxe',800000,100000,50000,300000,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','type-deluxe','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            val id = booking(rooms = listOf("r101", "r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(2)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("First Guest", "012345678909"))))
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            clock.now = Instant.parse("2026-09-26T01:00:00Z")
            relogin()
            call(post("$base/bookings/$id/rooms/$second/reinstate"), owner)
            checkIn(id, second, mapOf("people" to listOf(person("Returning Guest", "012345678902")), "applyEarlySurcharge" to true))
            val before = call(get("$base/bookings/$id"), owner)
            val firstTotal = before["rooms"].first { it["id"].asText() == first }["roomTotal"].asLong()
            val moved =
                call(
                    post("$base/bookings/$id/rooms/$second/move"),
                    owner,
                    mapOf(
                        "roomId" to "r105",
                        "reason" to "Upgrade",
                        "rerate" to true,
                    ),
                )
            val changed = moved["rooms"].first { it["id"].asText() == second }
            assertEquals(1_600_000, changed["roomTotal"].asLong())
            assertEquals(firstTotal, moved["rooms"].first { it["id"].asText() == first }["roomTotal"].asLong())
            assertEquals(
                listOf("2026-09-26", "2026-09-27"),
                jdbc.queryForList(
                    "select d->>'date' from reservations r, jsonb_array_elements(r.priced_dates) d where r.id=?",
                    String::class.java,
                    second,
                ),
            )
        }

        @Test fun `dispatch checkout filter includes desk workflows without inspections paginates and drops cancelled work`() {
            val first = booking(rooms = listOf("r101"))
            val second = booking(rooms = listOf("r102"))
            checkIn(first, room(first), mapOf("people" to listOf(person("Demo Guest One", "012345678909"))))
            checkIn(second, room(second), mapOf("people" to listOf(person("Demo Guest Two", "012345678902"))))
            val path = "$base/bookings?checkoutPending=true&size=1"
            assertEquals(0, call(get(path), clerk)["items"].size())
            for (id in listOf(first, second)) {
                val started = step(id, "initiate")
                assertFalse(started["checkout"]["inspectionRequired"].asBoolean())
                assertEquals(0, started["checkout"]["inspectionTaskIds"].size())
            }
            val page0 = call(get(path), clerk)
            val page1 = call(get("$path&page=1"), clerk)
            assertTrue(page0["hasNext"].asBoolean())
            assertFalse(page1["hasNext"].asBoolean())
            assertEquals(setOf(first, second), listOf(page0, page1).map { it["items"][0]["id"].asText() }.toSet())
            call(get("/api/booking/accommodations/hotel-b/bookings?checkoutPending=true"), clerk, expected = 404)
            for (id in listOf(first, second)) step(id, "cancel")
            assertEquals(0, call(get(path), clerk)["items"].size())
        }

        @Test fun `failed invoice enqueue rolls back checkout and a retry finishes exactly once`() {
            policy("tax.vat", """{"enabled":true,"percent":8}""")
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Demo Checkout Guest", "012345678909"))))
            step(id, "initiate")
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            step(id, "key-returned")
            val recorded = count("select count(*) from diflow_outbox")
            jdbc.execute(
                """
                create function reject_invoice_enqueue() returns trigger language plpgsql as 'begin
                  raise exception ''Injected invoice queue failure'';
                end';
                create trigger reject_invoice_enqueue before insert on checkout_invoice_jobs
                  for each row execute function reject_invoice_enqueue();
                """.trimIndent(),
            )
            try {
                // The injected PostgreSQL exception is an internal write error, not a transient availability failure.
                step(id, "finalize", expected = 500)
            } finally {
                jdbc.execute("drop trigger reject_invoice_enqueue on checkout_invoice_jobs; drop function reject_invoice_enqueue()")
            }
            assertEquals("CHECKED_IN", call(get("$base/bookings/$id"), owner)["status"].asText())
            assertEquals("OPEN", call(get("$base/bookings/$id"), owner)["folio"]["status"].asText())
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
            assertEquals(0, count("select count(*) from requests where origin='checkout_finalized'"))
            assertEquals(recorded, count("select count(*) from diflow_outbox"))
            assertEquals(emptyList<String>(), drafts.calls)
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            step(id, "finalize")
            assertEquals(listOf("hotel-a:$id:CHECKED_OUT"), drafts.calls)
            assertEquals(1, count("select count(*) from checkout_invoice_jobs"))
            assertEquals(1, processDrafts.execute())
            assertEquals(1, count("select count(*) from einvoices where booking_id='$id'"))
            assertEquals(0, count("select count(*) from checkout_invoice_jobs"))
            assertEquals(1, count("select count(*) from requests where origin='checkout_finalized'"))
        }

        @Test fun `checkout inspects records charges settles returns the key and finalizes once`() {
            policy("tax.vat", "{\"enabled\":true,\"percent\":8}")
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(
                "CHECKOUT_NOT_INITIATED",
                step(id, "charges", mapOf("lines" to emptyList<Any>()), 409)["params"]["reason"].asText(),
            )
            val pending = step(id, "initiate", expected = 409)
            assertEquals("PENDING", pending["params"]["status"].asText())
            assertEquals(second, pending["params"]["bookingRoomId"].asText())
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))

            // Starting the checkout is undecided about the inspection: no task exists until reception sends the rooms.
            val started = step(id, "initiate")
            assertEquals("IN_PROGRESS", listedStage(first)["checkoutStage"].asText())
            assertEquals("RECEPTION", started["checkout"]["triggerSource"].asText())
            assertFalse(started["checkout"]["inspectionRequired"].asBoolean())
            assertEquals(0, started["checkout"]["inspectionTaskIds"].size())
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            val workflow = step(id, "inspection-requested")["checkout"]
            assertEquals("AWAITING_INSPECTION", listedStage(first)["checkoutStage"].asText())
            assertEquals("AWAITING_INSPECTION", listedStage(second)["checkoutStage"].asText())
            assertTrue(workflow["inspectionRequired"].asBoolean())
            val tasks = workflow["inspectionTaskIds"].map { it.asText() }
            assertEquals(2, tasks.size)
            assertEquals(tasks, step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].map { it.asText() })
            assertEquals(tasks, step(id, "initiate")["checkout"]["inspectionTaskIds"].map { it.asText() })
            // A cancelled inspection is recreated on the next initiate.
            jdbc.update("update requests set status = 'cancelled_by_guest' where id = ?", tasks[0])
            val renewed = step(id, "initiate")["checkout"]["inspectionTaskIds"].map { it.asText() }
            assertFalse(tasks[0] in renewed)
            assertTrue(tasks[1] in renewed)
            assertEquals(2, renewed.size)
            assertEquals("BOOKING_INSPECTION_PENDING", step(id, "charges", mapOf("lines" to emptyList<Any>()), 409)["code"].asText())
            assertEquals(listOf("checkout_started", "checkout_step"), actions(id).filter { it.startsWith("checkout") })

            // Two hours past check-out the late surcharge needs the clerk's decision.
            clock.now = CHECK_OUT.plus(Duration.ofHours(2))
            relogin()
            renewed.forEach {
                jdbc.update(
                    "update requests set status = 'completed', owner_staff_id = 'clerk', updated_at = ? where id = ?",
                    Timestamp.from(clock.now),
                    it,
                )
            }
            val read = call(get("$base/bookings/$id/checkout"), clerk)
            assertEquals("${clock.now}", read["checkout"]["inspectionCompletedAt"].asText())
            // Amounts go to a holder of billing.folio.read only (decision I9), here the owner.
            val quoted = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]["amount"].asLong()
            assertTrue(quoted > 0)
            val lines =
                listOf(mapOf("description" to "Minibar", "quantity" to 2, "unitAmount" to 50_000, "bookingRoomId" to row(id, "r101")))
            val confirm = step(id, "charges", mapOf("lines" to lines), 409, owner)
            assertEquals("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertEquals(quoted, confirm["params"]["amount"].asLong())
            assertEquals(
                "lines[0].quantity",
                step(id, "charges", mapOf("lines" to listOf(lines[0] + ("quantity" to 0))), 400)["params"]["field"].asText(),
            )
            assertEquals(
                "lines[0].quantity",
                step(id, "charges", mapOf("lines" to listOf(lines[0] + ("quantity" to 1.5))), 400)["params"]["field"].asText(),
            )
            step(id, "charges", mapOf("lines" to lines + lines, "applyLateSurcharge" to true))
            // CO-01: the clerk does not see the recorded lines (decision I9), so may not record over them.
            val again = mapOf("lines" to lines, "applyLateSurcharge" to true)
            assertEquals("BOOKING_FORBIDDEN", step(id, "charges", again, 403)["code"].asText())
            assertEquals(2, count("select count(*) from folio_charges where type = 'EXTRA'"))
            // CO-02: each line carries its own VAT: the hotel's 8 %, 10 % for beer, none for damage compensation.
            val room = "bookingRoomId" to row(id, "r101")
            val beer = mapOf("description" to "Bia", "quantity" to 2, "unitAmount" to 30_000, "vat" to "FULL_RATE", room)
            val damage = mapOf("description" to "Vỡ cốc", "quantity" to 1, "unitAmount" to 100_000, "vat" to "NONE", room)
            val unknown = mapOf("lines" to listOf(lines[0] + ("vat" to "ZERO")), "applyLateSurcharge" to true)
            assertEquals("lines[0].vat", step(id, "charges", unknown, 400, owner)["params"]["field"].asText())
            step(id, "charges", mapOf("lines" to lines + beer + damage, "applyLateSurcharge" to true), actor = owner)
            assertEquals(
                setOf("Minibar 8 8000", "Bia 10 6000", "Vỡ cốc null 0"),
                jdbc
                    .queryForList("select description, vat_percent, vat_amount from folio_charges where type = 'EXTRA'")
                    .map { "${it["description"]} ${it["vat_percent"]} ${it["vat_amount"]}" }
                    .toSet(),
            )
            step(id, "charges", again, actor = owner)
            assertEquals(1, count("select count(*) from folio_charges where type = 'EXTRA'"))
            assertEquals(100_000, count("select amount from folio_charges where type = 'EXTRA'"))
            assertEquals(
                quoted.toInt(),
                count("select sum(amount) from folio_charges where type = 'SURCHARGE' and ref_type = 'LATE_CHECK_OUT'"),
            )
            val balance = call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong()
            assertTrue(balance > 0)

            assertEquals(
                balance,
                step(id, "key-returned", expected = 409, actor = owner).let {
                    assertEquals("BOOKING_BALANCE_DUE", it["code"].asText())
                    it["params"]["balance"].asLong()
                },
            )
            assertEquals("BOOKING_KEY_NOT_RETURNED", step(id, "finalize", expected = 409)["code"].asText())
            // The guest overpays: the key comes back, but finalize waits for the refund (decision B8).
            pay(id, balance + 50_000)
            val key = step(id, "key-returned")["checkout"]
            assertEquals("${clock.now}", key["keyReturnedAt"].asText())
            clock.now = clock.now.plusSeconds(60)
            assertEquals(key["keyReturnedAt"], step(id, "key-returned")["checkout"]["keyReturnedAt"])
            assertEquals("KEY_RETURNED", step(id, "charges", mapOf("lines" to lines), 409)["params"]["reason"].asText())
            assertTrue(step(id, "invoice-printed")["checkout"]["invoicePrintedAt"].isTextual)
            assertTrue(drafts.calls.isEmpty())
            val overpaid = step(id, "finalize", expected = 409, actor = owner)
            assertEquals("BOOKING_REFUND_DUE", overpaid["code"].asText())
            assertEquals(-50_000, overpaid["params"]["balance"].asLong())
            assertEquals("OPEN", call(get("$base/bookings/$id"), owner)["folio"]["status"].asText())
            call(
                post("/api/billing/accommodations/hotel-a/bookings/$id/refunds").header("Idempotency-Key", "refund-$id"),
                owner,
                mapOf("amount" to 50_000, "method" to "CARD", "reason" to "Overpaid"),
                201,
            )

            // Queue failure must roll back checkout; deleting secrets is not part of checkout.
            jdbc.execute(
                """
                create function reject_guest_queue() returns trigger language plpgsql as 'begin
                  if NEW.purge_after is not null then raise exception ''Injected queue failure''; end if;
                  return NEW;
                end';
                create trigger reject_guest_queue before update on guest_common for each row execute function reject_guest_queue();
                """.trimIndent(),
            )
            try {
                assertEquals("BOOKING_UNAVAILABLE", step(id, "finalize", expected = 503)["code"].asText())
                assertEquals("CHECKED_IN", call(get("$base/bookings/$id"), owner)["status"].asText())
                assertEquals("OPEN", call(get("$base/bookings/$id"), owner)["folio"]["status"].asText())
                assertEquals(0, count("select count(*) from guest_common where purge_after is not null"))
            } finally {
                jdbc.execute("drop trigger reject_guest_queue on guest_common; drop function reject_guest_queue()")
            }
            jdbc.execute(
                """
                create function reject_guest_delete() returns trigger language plpgsql as 'begin
                  raise exception ''Injected deletion failure'';
                end';
                create trigger reject_guest_delete before delete on guest_sensitive for each row execute function reject_guest_delete();
                """.trimIndent(),
            )
            val done = step(id, "finalize")
            assertEquals("CHECKED_OUT", done["bookingStatus"].asText())
            assertEquals("${clock.now}", done["checkout"]["finalizedAt"].asText())
            assertEquals("CLOSED", call(get("$base/bookings/$id/checkout"), owner)["folio"]["status"].asText())
            assertNull(done["lateSurcharge"].textValue())
            assertEquals(listOf("hotel-a:$id:CHECKED_OUT"), drafts.calls)
            val booking = call(get("$base/bookings/$id"), owner)
            assertEquals("CHECKED_OUT", booking["status"].asText())
            // Decision I9: folio amounts need billing.folio.read on top of booking.booking.read.
            assertEquals(0, booking["folio"]["balance"].asLong())
            for (token in listOf(viewer, clerk)) {
                val read = call(get("$base/bookings/$id"), token)
                assertEquals(id, read["id"].asText())
                assertTrue(read.path("folio").let { it.isNull || it.isMissingNode })
                assertTrue(read["roomsTotal"].isNull)
            }
            staff("cashier", listOf("booking.booking.read", "billing.folio.read"))
            val cashier = login("STAFF", "cashier@example.test", "hotel-a")
            assertEquals(booking["folio"], call(get("$base/bookings/$id"), cashier)["folio"])
            assertTrue(booking["rooms"].all { it["status"].asText() == "CHECKED_OUT" })
            assertEquals(0, count("select count(*) from reservations where checkout_finalized_at is null"))
            // B31: the stay report and document re-issue keep the data for guest.identity_retention after checkout.
            val retained = clock.now.plus(Duration.ofHours(24))
            assertEquals(retained, purgeAfter("guest-hotel-a"))
            assertEquals(0L, purge.overdue())
            clock.now = retained
            relogin()
            assertTrue(purge.overdue() > 0)
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            try {
                org.junit.jupiter.api.Assertions
                    .assertThrows(DataAccessException::class.java) { purge.execute() }
                assertEquals("CHECKED_OUT", call(get("$base/bookings/$id"), owner)["status"].asText())
                assertEquals(0, count("select count(*) from guest_common where purged_at is not null"))
                assertTrue(purge.overdue() > 0)
            } finally {
                jdbc.execute("drop trigger reject_guest_delete on guest_sensitive; drop function reject_guest_delete()")
            }
            assertTrue(purge.execute() > 0)
            assertEquals(0, count("select count(*) from guest_common where booking_id = '$id' and purged_at is null"))
            assertEquals(0, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            assertEquals(
                "Nguyen Van hotel-a",
                jdbc.queryForObject("select buyer_name from einvoices where booking_id = ?", String::class.java, id),
            )
            assertEquals("DRAFT", jdbc.queryForObject("select status from einvoices where booking_id = ?", String::class.java, id))
            val finished = actions(id)
            // The owner recording over the clerk's charges (CO-01) is one step more, and sending the rooms to inspection another.
            assertEquals(6, finished.count { it == "checkout_step" })
            assertEquals(1, finished.count { it == "checked_out" })

            // Every step answers the finished workflow unchanged; the draft is requested once.
            clock.now = clock.now.plusSeconds(60)
            assertEquals(done["checkout"], step(id, "finalize")["checkout"])
            assertEquals(done["checkout"], step(id, "initiate")["checkout"])
            assertEquals(done["checkout"], step(id, "charges", mapOf("lines" to lines), 200)["checkout"])
            assertEquals(1, drafts.calls.size)
            assertEquals(finished, actions(id))
            // B73: a finalized checkout cannot be cancelled.
            assertEquals("CHECKOUT_FINALIZED", step(id, "cancel", expected = 409)["params"]["reason"].asText())
            assertEquals(finished, actions(id))
        }

        @Test fun `an overdue booking stay and its guest's access outlive the checkout job, reopen on extension and survive a bad draft`() {
            val id = booking(rooms = listOf("r101"))
            val row = call(get("$base/bookings/$id"), owner)["rooms"][0]["id"].asText()
            val stay = checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val reservation = stay["booking"]["rooms"][0]["reservationId"].asText()
            val token = stay["guestCredential"]["accessToken"].asText()
            // A Guest QR stay no booking created ends at the same time; the job still closes that one.
            val legacy =
                externalPms {
                    call(
                        post("/api/booking/accommodations/hotel-a/reservations"),
                        owner,
                        mapOf("roomId" to "r102", "expiresAt" to "$CHECK_OUT"),
                        201,
                    )["reservation"]["id"].asText()
                }
            assertTrue(step(id, "initiate")["checkout"]["inspectionTaskIds"].isEmpty)
            clock.now = CHECK_OUT.plus(Duration.ofHours(25))
            relogin()

            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            // Decision B4: the job leaves the booking stay open; the room stays OCCUPIED and shows OVERDUE.
            assertEquals(1, finalizeDue.execute())
            // B32: the in-house booking is still open, so its occupant and booker data outlive the purge job.
            purge.execute()
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            assertEquals(0, count("select count(*) from guest_common where booking_id = '$id' and purged_at is not null"))
            assertEquals(0, finalizeDue.execute())
            assertNull(finalizedAt(reservation))
            assertTrue(finalizedAt(legacy) != null)
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertEquals("DIRTY", roomStatus("r102"))
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_finalized' and room_id = 'r101'"))
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_finalized' and room_id = 'r102'"))
            // REQ-05: the guest is still in house, so the QR of the planned stay still works, guest pages included.
            assertEquals(reservation, call(get("/api/authentication/me"), token)["id"].asText())
            call(get("/api/booking/guest/checkout-request"), token)
            // CO-05: the desk can hand the late guest a new QR; it runs for the overstay lease and is renewed on use.
            val late = call(post("/api/booking/accommodations/hotel-a/reservations/$reservation/qr"), clerk)
            assertEquals(clock.now.plus(Duration.ofMinutes(15)), Instant.parse(late["expiresAt"].asText()))
            call(get("/api/authentication/me"), late["accessToken"].asText())
            // Only a row Booking still has IN_HOUSE is held open: as a no-show, cancelled or reversed one it is over.
            jdbc.update("update reservations set status = 'CANCELLED' where id = ?", reservation)
            val ended = call(get("/api/authentication/me"), token, expected = 401)
            assertEquals("AUTHENTICATION_STAY_ENDED", ended["code"].asText())
            jdbc.update("update reservations set status = 'IN_HOUSE' where id = ?", reservation)
            call(get("/api/authentication/me"), token)
            // Decision B7': the staff close API never closes a booking's stay; only the booking finalize does.
            val close = "/api/booking/accommodations/hotel-a/reservations/$reservation/close"
            assertEquals("RESERVATION_BOOKING_OWNED", call(post(close), owner, expected = 409)["code"].asText())
            assertNull(finalizedAt(reservation))
            assertEquals("OCCUPIED", roomStatus("r101"))
            // Nobody else gets the room while the guest is overdue, not even a Guest QR stay.
            val taken =
                externalPms {
                    call(
                        post("/api/booking/accommodations/hotel-a/reservations"),
                        owner,
                        mapOf("roomId" to "r101", "expiresAt" to "${clock.now.plus(Duration.ofHours(2))}"),
                        409,
                    )
                }
            assertEquals("RESERVATION_OVERLAP", taken["code"].asText())

            // A DAY stay a day and an hour late owes the night it slept; the checkout shows it and does not ask to extend.
            val owed = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]["rooms"][0]["overdue"]
            assertEquals(1, owed["nights"].size())
            assertTrue(owed["nights"][0]["amount"].asLong() > 0)
            assertTrue(
                call(get("$base/bookings/$id/checkout"), clerk)["lateSurcharge"]["rooms"][0]["overdue"]["nights"][0]["amount"].isNull,
            )
            val version = call(get("$base/bookings/$id"), owner)["version"].asLong()
            val newOut = clock.now.plus(Duration.ofHours(1))
            edit(id, version, mapOf("checkOut" to "$newOut"))
            // The stay reopens; a newly issued JWT follows the new expiry, while the old JWT stays expired: no longer an
            // overstay, the extended stay gets its guest a new QR.
            assertEquals(
                newOut,
                jdbc.queryForObject("select expires_at from reservations where id = ?", Timestamp::class.java, reservation)!!.toInstant(),
            )
            call(get("/api/authentication/me"), token, expected = 401)
            val renewed = call(post("/api/booking/accommodations/hotel-a/reservations/$reservation/qr"), owner)["accessToken"].asText()
            call(get("/api/authentication/me"), renewed)

            val recorded = step(id, "charges", emptyMap())
            assertNull(recorded["lateSurcharge"]["amount"].takeIf { it.asLong() > 0 })
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            step(id, "key-returned")
            drafts.fail = true
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            assertEquals(1, count("select count(*) from checkout_invoice_jobs where booking_id='$id'"))
            assertEquals(1, processDrafts.execute())
            assertEquals(0, count("select count(*) from checkout_invoice_jobs where booking_id='$id'"))
            // The actual checkout ends every QR of the stay at once.
            for (credential in listOf(renewed, token, late["accessToken"].asText())) {
                assertEquals("AUTHENTICATION_STAY_ENDED", call(get("/api/authentication/me"), credential, expected = 401)["code"].asText())
            }
            assertEquals(
                "RESERVATION_EXPIRED",
                call(post("/api/booking/accommodations/hotel-a/reservations/$reservation/qr"), clerk, expected = 409)["code"].asText(),
            )
            assertEquals(listOf("hotel-a:$id:CHECKED_OUT"), drafts.calls)
            assertEquals("CLOSED", call(get("$base/bookings/$id"), owner)["folio"]["status"].asText())
            assertTrue(finalizedAt(reservation) != null)
            assertEquals("DIRTY", roomStatus("r101"))
            val checkedOut = clock.now
            clock.now = newOut.plusSeconds(60)
            assertEquals(0, finalizeDue.execute())
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_finalized' and room_id = 'r101'"))
            call(get("/api/authentication/me"), token, expected = 401)
            // The late checkout starts the retention window; the earlier queue entry is only a re-check.
            clock.now = checkedOut.plus(Duration.ofHours(24)).minusSeconds(1)
            purge.execute()
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            clock.now = checkedOut.plus(Duration.ofHours(24))
            assertTrue(purge.execute() > 0)
            assertEquals(0, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            assertEquals(0, count("select count(*) from guest_common where booking_id = '$id' and purged_at is null"))
        }

        @Test fun `a booker of another open booking keeps its profile until that booking closes too`() {
            val first = booking(rooms = listOf("r101"))
            val later = booking(rooms = listOf("r102"), checkIn = CHECK_OUT, checkOut = CHECK_OUT.plus(Duration.ofDays(2)))
            checkIn(first, room(first), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            step(first, "initiate")
            step(first, "charges", emptyMap())
            pay(first, call(get("$base/bookings/$first/checkout"), owner)["folio"]["balance"].asLong())
            step(first, "key-returned")
            assertEquals("CHECKED_OUT", step(first, "finalize")["bookingStatus"].asText())
            val checkedOut = clock.now

            // B32: the shared booker waits for the open booking's planned check-out plus the retention hours.
            assertEquals(CHECK_OUT.plus(Duration.ofDays(3)), purgeAfter("guest-hotel-a"))
            // Q176: cancelling that booking closes the last one, so the hours run from the cancel instead.
            call(post("$base/bookings/$later/cancel"), owner, mapOf("reason" to "Guest asked"), 200)
            assertEquals(checkedOut.plus(Duration.ofHours(24)), purgeAfter("guest-hotel-a"))
            clock.now = checkedOut.plus(Duration.ofHours(24)).minusSeconds(1)
            assertEquals(0, purge.execute())
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            // Re-checked when due: no open booking is left and the last closure's window has ended.
            clock.now = checkedOut.plus(Duration.ofHours(24))
            assertTrue(purge.execute() > 0)
            assertEquals(0, count("select count(*) from guest_common where booking_id = '$first' and purged_at is null"))
            assertEquals(0, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
        }

        @Test fun `departures keep an in-house stay past its check-out, first and flagged overdue`() {
            val overdue = booking(rooms = listOf("r101"))
            checkIn(overdue, room(overdue), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val leaving = booking(rooms = listOf("r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            checkIn(leaving, room(leaving), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            // 2026-09-27 08:00 local: the first guest should have left yesterday, the second leaves today at 10:00.
            clock.now = CHECK_OUT.plus(Duration.ofHours(22))
            relogin()
            val departures = "$base/bookings?status=CHECKED_IN&from=2026-09-27&to=2026-09-27"

            // B10: the overlap alone loses the guest still in house past yesterday's check-out.
            assertEquals(listOf(leaving), call(get(departures), clerk)["items"].map { it["id"].asText() })
            val listed = call(get("$departures&includeOverdue=true"), clerk)["items"]
            assertEquals(listOf(overdue, leaving), listed.map { it["id"].asText() })
            assertEquals(listOf(true, false), listed.map { it["overdue"].asBoolean() })
            // R6-web-03: the tape chart keeps the overdue guest on its room today with the planned check-out, but not in a
            // window that starts after now.
            val today = call(get("$base/tape-chart?from=2026-09-27&to=2026-09-27"), clerk)["rooms"]
            val bar = today.first { it["roomId"].asText() == "r101" }["segments"].single()
            assertEquals(overdue, bar["bookingId"].asText())
            assertEquals("IN_HOUSE", bar["roomStatus"].asText())
            assertEquals("$CHECK_OUT", bar["checkOut"].asText())
            assertEquals(listOf(leaving), today.first { it["roomId"].asText() == "r102" }["segments"].map { it["bookingId"].asText() })
            val later = call(get("$base/tape-chart?from=2026-09-28&to=2026-09-28"), clerk)["rooms"]
            assertTrue(later.first { it["roomId"].asText() == "r101" }["segments"].isEmpty)
            // Today's guest is overdue too once its check-out time passes; the longest overdue still leads, not the newest.
            clock.now = CHECK_OUT.plus(Duration.ofDays(1)).plusSeconds(60)
            relogin()
            assertEquals(
                listOf(overdue to true, leaving to true),
                call(get("$departures&includeOverdue=true"), clerk)["items"].map { it["id"].asText() to it["overdue"].asBoolean() },
            )
        }

        @Test fun `a group partly in house lists the rooms it still has to arrive`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val other = booking(rooms = listOf("r103"))
            val arrivals = "$base/bookings?from=2026-09-25&to=2026-09-25"

            fun counts() =
                call(get(arrivals), clerk)["items"].associate {
                    it["id"].asText() to Triple(it["status"].asText(), it["roomCount"].asInt(), it["pendingRoomCount"].asInt())
                }
            assertEquals(mapOf(id to Triple("CONFIRMED", 2, 2), other to Triple("CONFIRMED", 1, 1)), counts())
            // B100: one room in house turns the booking CHECKED_IN, while r102 is still to arrive.
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(Triple("CHECKED_IN", 2, 1), counts()[id])
            checkIn(id, row(id, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            assertEquals(Triple("CHECKED_IN", 2, 0), counts()[id])
            assertEquals(Triple("CONFIRMED", 1, 1), counts()[other])
        }

        @Test fun `a payment racing finalize keeps the folio open for its refund`() {
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            step(id, "initiate")
            step(id, "charges", emptyMap())
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            step(id, "key-returned")
            val folio = jdbc.queryForObject("select id from folios where booking_id = ?", String::class.java, id)!!
            val paid = jdbc.queryForObject("select id from payments where folio_id = ?", String::class.java, folio)!!

            // Another desk records 50 000 more: its transaction holds the folio lock and commits only once finalize has
            // read the settled balance it saw before and waits on that lock.
            requireNotNull(jdbc.dataSource).connection.use { racing ->
                racing.autoCommit = false
                racing.prepareStatement("select id from folios where id = ? for update").use {
                    it.setString(1, folio)
                    it.executeQuery().close()
                }
                racing
                    .prepareStatement(
                        "insert into cash_entries select (jsonb_populate_record(c, jsonb_build_object('id', 'race-cash', " +
                            "'amount', 50000, 'idempotency_key', null, 'request_fingerprint', null))).* from cash_entries c " +
                            "where id = (select cash_entry_id from payments where id = ?)",
                    ).use {
                        it.setString(1, paid)
                        it.executeUpdate()
                    }
                racing
                    .prepareStatement(
                        "insert into payments select (jsonb_populate_record(p, jsonb_build_object('id', 'race-payment', " +
                            "'amount', 50000, 'idempotency_key', 'race', 'cash_entry_id', 'race-cash'))).* from payments p where id = ?",
                    ).use {
                        it.setString(1, paid)
                        it.executeUpdate()
                    }
                val pool = Executors.newSingleThreadExecutor()
                try {
                    val finalize = pool.submit<JsonNode> { step(id, "finalize", expected = 409) }
                    val waitUntil = System.nanoTime() + TimeUnit.SECONDS.toNanos(20)
                    while (count("select count(*) from pg_stat_activity where wait_event_type = 'Lock'") == 0) {
                        assertTrue(System.nanoTime() < waitUntil, "finalize never waited on the folio lock")
                        Thread.sleep(20)
                    }
                    racing.commit()
                    val refused = finalize.get(30, TimeUnit.SECONDS)
                    assertEquals("BOOKING_REFUND_DUE", refused["code"].asText())
                    assertTrue(refused.path("params").path("balance").isMissingNode)
                } finally {
                    pool.shutdownNow()
                }
            }
            val booking = call(get("$base/bookings/$id"), owner)
            assertEquals("CHECKED_IN", booking["status"].asText())
            assertEquals("OPEN", booking["folio"]["status"].asText())
            assertEquals(-50_000, booking["folio"]["balance"].asLong())

            val beforeCancel = call(get("$base/bookings/$id/checkout"), owner)
            val rejectedCancel = step(id, "cancel", expected = 409)
            assertEquals("BOOKING_INVALID_STATE", rejectedCancel["code"].asText())
            assertEquals("KEY_RETURNED", rejectedCancel["params"]["reason"].asText())
            assertEquals(beforeCancel, call(get("$base/bookings/$id/checkout"), owner))
            assertEquals(0, actions(id).count { it == "checkout_cancelled" })

            // The folio is still open, so the overpayment is refunded and the checkout finalizes at a zero balance.
            call(
                post("/api/billing/accommodations/hotel-a/bookings/$id/refunds").header("Idempotency-Key", "refund-$id"),
                owner,
                mapOf("amount" to 50_000, "method" to "CARD", "reason" to "Overpaid"),
                201,
            )
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            val closed = call(get("$base/bookings/$id/checkout"), owner)["folio"]
            assertEquals("CLOSED", closed["status"].asText())
            assertEquals(0, closed["balance"].asLong())
        }

        @Test fun `a finalized checkout withdraws open requests but preserves the completed inspection`() {
            val id = booking(rooms = listOf("r101"))
            val stay = checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val guest = stay["guestCredential"]["accessToken"].asText()
            val case = call(post("/api/analytic/accommodations/hotel-a/guest-service-requests"), guest, expected = 201)
            val request =
                call(
                    post("/api/task/accommodations/hotel-a/tasks"),
                    guest,
                    mapOf(
                        "category" to "house-keeping",
                        "content" to "Two towels",
                        "processId" to case["processId"].asText(),
                        "processVersion" to case["processVersion"].asInt(),
                        "caseId" to case["caseId"].asText(),
                    ),
                    201,
                )["id"].asText()
            step(id, "initiate")
            val inspection = step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].single().asText()
            jdbc.update("update requests set status = 'completed', owner_staff_id = 'clerk' where id = ?", inspection)
            staff("desk", CLERK_PERMISSIONS)
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            step(id, "key-returned")
            // The guest wrote on the open request and the dispatcher has not acted on it yet.
            jdbc.update(
                "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,push_status," +
                    "expires_at,next_attempt_at,created_at) values('guest-message','hotel-a',?,'desk',?,'TASK_GUEST_MESSAGE'," +
                    "'Khách nhắn','Thêm khăn','PENDING',?,?,?)",
                request,
                "$request:TASK_GUEST_MESSAGE:m1",
                Timestamp.from(clock.now.plus(Duration.ofDays(1))),
                Timestamp.from(clock.now),
                Timestamp.from(clock.now),
            )

            fun statuses() =
                jdbc
                    .queryForList("select id, status from requests where id in (?, ?)", request, inspection)
                    .associate { it["id"] to it["status"] }
            assertEquals(mapOf(request to "broadcasted", inspection to "completed"), statuses())

            fun handOver() =
                jdbc.queryForMap(
                    "select read_at is not null as read, push_status from notifications where kind = 'GUEST_QR_READY' " +
                        "and params->>'reservationId' = ?",
                    stay["booking"]["rooms"][0]["reservationId"].asText(),
                )
            assertEquals(mapOf("read" to false, "push_status" to "PENDING"), handOver())

            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            // CI-08: the QR hand-over of a stay that is over lapses for the clerk's phone; its push never goes out.
            assertEquals(mapOf("read" to true, "push_status" to "CANCELLED"), handOver())
            // The open guest request ends; the inspection remains completed.
            assertEquals(mapOf(request to "cancelled_by_reception", inspection to "completed"), statuses())
            assertEquals(1, count("select count(*) from notifications where id = 'guest-message' and read_at is not null"))
            assertEquals(
                1,
                count(
                    "select count(*) from request_activities where action = 'withdraw' and details->>'reason' = 'stay_ended' " +
                        "and actor_staff_id is null and actor_reservation_id is null and request_id in ('$request', '$inspection')",
                ),
            )
            assertEquals(
                0,
                count("select count(*) from notifications where request_id in ('$request', '$inspection') and push_status = 'PENDING'"),
            )
            // The guest's BPMN case aborts where it waited, recorded by the system.
            assertEquals(
                mapOf("element_id" to "Gateway_AwaitFirstClaim", "lifecycle" to "PI_ABORT", "actor_id" to null, "reason" to "stay_ended"),
                jdbc.queryForMap(
                    "select element_id, lifecycle, actor_id, attributes->>'reason' reason from diflow_outbox where case_id = ? " +
                        "order by sequence desc limit 1",
                    case["caseId"].asText(),
                ),
            )
            // A repeated finalize closes nothing twice.
            step(id, "finalize")
            assertEquals(1, count("select count(*) from request_activities where details->>'reason' = 'stay_ended'"))
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_finalized' and status = 'broadcasted'"))
        }

        @Test fun `checkout shows money only to a caller holding billing folio read`() {
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val checkout = "$base/bookings/$id/checkout"
            // Decision I9: the clerk checks guests out without billing.folio.read, so no checkout answer carries the folio,
            // only whether it is settled.
            val started = step(id, "initiate")
            assertTrue(started["folio"].isNull)
            assertFalse(started["settled"].asBoolean())
            assertTrue(call(get(checkout), clerk)["folio"].isNull)

            // Two hours late: the clerk learns that a surcharge applies, never its amount, and may not waive it.
            clock.now = CHECK_OUT.plus(Duration.ofHours(2))
            relogin()
            staff("cashier", CLERK_PERMISSIONS + "billing.folio.read")
            val cashier = login("STAFF", "cashier@example.test", "hotel-a")
            val late = call(get(checkout), clerk)["lateSurcharge"]
            assertTrue(late["amount"].isNull)
            assertEquals(
                listOf("101", "HOURLY", "null"),
                late["rooms"][0].let { listOf(it["roomCode"], it["tier"], it["amount"]) }.map { it.asText() },
            )
            assertFalse(late["autoApplyToFolio"].asBoolean())
            assertTrue(call(get(checkout), cashier)["lateSurcharge"]["amount"].asLong() > 0)
            val none = mapOf("lines" to emptyList<Any>())
            val confirm = step(id, "charges", none, 409)
            assertEquals("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertTrue(confirm.path("params").path("amount").isMissingNode)
            assertEquals("BOOKING_FORBIDDEN", step(id, "charges", none + ("applyLateSurcharge" to false), 403)["code"].asText())
            call(post("$checkout/charges"), cashier, none + ("applyLateSurcharge" to false))
            assertEquals(0, count("select count(*) from folio_charges where type = 'SURCHARGE' and ref_type = 'LATE_CHECK_OUT'"))
            val charged = step(id, "charges", none + ("applyLateSurcharge" to true))
            assertTrue(charged["folio"].isNull)
            assertFalse(charged["settled"].asBoolean())
            assertEquals(1, count("select count(*) from folio_charges where type = 'SURCHARGE' and ref_type = 'LATE_CHECK_OUT'"))

            // Refusals keep their code but drop the balance for the clerk; the cashier still reads it.
            val folio = call(get(checkout), cashier)["folio"]
            assertEquals(call(get("$base/bookings/$id"), owner)["folio"], folio)
            val due = step(id, "key-returned", expected = 409)
            assertEquals("BOOKING_BALANCE_DUE", due["code"].asText())
            assertTrue(due.path("params").path("balance").isMissingNode)
            assertEquals(folio["balance"], call(post("$checkout/key-returned"), cashier, expected = 409)["params"]["balance"])
            pay(id, folio["balance"].asLong() + 50_000)
            assertFalse(step(id, "key-returned")["settled"].asBoolean())
            val refund = step(id, "finalize", expected = 409)
            assertEquals("BOOKING_REFUND_DUE", refund["code"].asText())
            assertTrue(refund.path("params").path("balance").isMissingNode)
            call(
                post("/api/billing/accommodations/hotel-a/bookings/$id/refunds").header("Idempotency-Key", "refund-$id"),
                owner,
                mapOf("amount" to 50_000, "method" to "CARD", "reason" to "Overpaid"),
                201,
            )
            assertTrue(call(get(checkout), clerk)["settled"].asBoolean())
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
        }

        @Test fun `the key quotes the late surcharge again when the guest left later than the charges`() {
            surchargePolicy(autoApply = false)
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val checkout = "$base/bookings/$id/checkout"
            // Charges recorded within the grace period owe no surcharge; the guest pays them in full.
            clock.now = CHECK_OUT.plus(Duration.ofMinutes(5))
            relogin()
            step(id, "initiate")
            val minibar = mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 20_000)
            step(id, "charges", mapOf("lines" to listOf(minibar)), actor = owner)
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
            pay(id, call(get(checkout), owner)["folio"]["balance"].asLong())

            // CO-08: the key comes back two hours late, so the surcharge is decided again at the key.
            clock.now = CHECK_OUT.plus(Duration.ofHours(2))
            relogin()
            val quoted = call(get(checkout), owner)["lateSurcharge"]["amount"].asLong()
            assertTrue(quoted > 0)
            val unpriced = step(id, "key-returned", expected = 409)
            assertEquals("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", unpriced["code"].asText())
            assertTrue(unpriced.path("params").path("amount").isMissingNode)
            assertEquals(quoted, step(id, "key-returned", expected = 409, actor = owner)["params"]["amount"].asLong())
            assertEquals("BOOKING_FORBIDDEN", step(id, "key-returned", mapOf("applyLateSurcharge" to false), 403)["code"].asText())
            assertEquals(
                "applyLateSurcharge",
                step(id, "key-returned", mapOf("applyLateSurcharge" to "yes"), 400, owner)["params"]["field"].asText(),
            )
            val due = step(id, "key-returned", mapOf("applyLateSurcharge" to true))
            assertTrue(due["checkout"]["keyReturnedAt"].isNull)
            assertFalse(due["settled"].asBoolean())
            assertEquals(quoted.toInt(), count("select sum(amount) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
            // The recorded extras stay as they are.
            assertEquals(
                listOf("Minibar"),
                jdbc.queryForList("select description from folio_charges where type = 'EXTRA'", String::class.java),
            )
            assertTrue(call(get(checkout), owner)["folio"]["balance"].asLong() >= quoted)
            pay(id, call(get(checkout), owner)["folio"]["balance"].asLong())

            // The quote is unchanged since: the key comes back without another decision, and finalize prices nothing.
            val key = step(id, "key-returned")["checkout"]
            assertEquals("${clock.now}", key["keyReturnedAt"].asText())
            clock.now = clock.now.plus(Duration.ofHours(1))
            relogin()
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            assertEquals(1, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
            val requoted =
                jdbc.queryForList(
                    "select detail::text from booking_history where booking_id = ? and action = 'checkout_step' and detail->>'requotedAtKey' = 'true'",
                    String::class.java,
                    id,
                )
            assertEquals(1, requoted.size)
        }

        @Test fun `the key keeps the charges step's waiver while the late quote is unchanged`() {
            // 15 minutes of grace and 30-minute blocks: two hours and one minute late bill the same two hours.
            surchargePolicy(autoApply = false)
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            clock.now = CHECK_OUT.plus(Duration.ofHours(2))
            relogin()
            step(id, "initiate")
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "applyLateSurcharge" to false), actor = owner)
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            clock.now = clock.now.plusSeconds(60)
            assertTrue(step(id, "key-returned")["checkout"]["keyReturnedAt"].isTextual)
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
        }

        @Test fun `a native StayFlow accommodation takes its stays from booking check-ins only`() {
            val reservations = "/api/booking/accommodations/hotel-a/reservations"
            val manual = mapOf("roomId" to "r101", "expiresAt" to "${START.plus(Duration.ofHours(2))}")
            // Decision K3: capabilities come first, then the PMS mode.
            call(post(reservations), viewer, manual, 403)
            assertEquals("RESERVATION_NATIVE_PMS_BOOKING_REQUIRED", call(post(reservations), owner, manual, 409)["code"].asText())
            assertEquals(0, count("select count(*) from reservations where code is not null"))
            assertEquals("READY", roomStatus("r101"))

            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(1, count("select count(*) from reservations"))
            // Where StayFlow is not the PMS a manual stay still works.
            externalPms { call(post(reservations), owner, manual + ("roomId" to "r102"), 201) }
            assertEquals(2, count("select count(*) from reservations"))
        }

        @Test fun `a Guest QR stay never takes a room or a room type a booking holds`() {
            val reservations = "/api/booking/accommodations/hotel-a/reservations"

            fun legacy(
                roomId: String,
                startsAt: Instant?,
                expiresAt: Instant,
                expected: Int,
            ) = externalPms {
                call(
                    post(reservations),
                    owner,
                    mapOf("roomId" to roomId, "startsAt" to startsAt?.toString(), "expiresAt" to "$expiresAt"),
                    expected,
                )
            }
            val later = CHECK_OUT.plus(Duration.ofDays(1))
            booking(rooms = listOf("r101"), checkIn = later, checkOut = later.plus(Duration.ofDays(1)))
            // The assigned room: overlapping is refused, touching the booking's check-in is fine.
            assertEquals("RESERVATION_OVERLAP", legacy("r101", null, later.plusSeconds(3600), 409)["code"].asText())
            assertEquals("RESERVATION_OVERLAP", legacy("r101", later.minusSeconds(3600), later.plusSeconds(1), 409)["code"].asText())
            val before = legacy("r101", null, later, 201)["reservation"]["id"].asText()
            // Extending that stay into the booking is refused too.
            val extended =
                call(patch("$reservations/$before/expiry"), owner, mapOf("expiresAt" to "${later.plusSeconds(60)}"), 409)
            assertEquals("RESERVATION_OVERLAP", extended["code"].asText())
            call(patch("$reservations/$before/expiry"), owner, mapOf("expiresAt" to "${later.minusSeconds(60)}"))

            // The room type: two unassigned rows plus r101's row fill r101, r102 and r103 (r104 is in maintenance).
            val night = later.plus(Duration.ofDays(3))
            booking(rooms = listOf("r101"), checkIn = night, checkOut = night.plus(Duration.ofDays(1)))
            call(
                post("$base/bookings"),
                clerk,
                body(List(2) { mapOf("roomTypeId" to "type-hotel-a") }, night, night.plus(Duration.ofDays(1))),
                201,
            )
            assertEquals("RESERVATION_OVERLAP", legacy("r102", night, night.plusSeconds(3600), 409)["code"].asText())
            // A room nobody can book takes no sellable room from its type.
            jdbc.update("update rooms set room_status_id = 'MAINTENANCE-hotel-a' where id = 'r103'")
            assertEquals("RESERVATION_OVERLAP", legacy("r102", night, night.plusSeconds(3600), 409)["code"].asText())
            // A HOLD past its expiry holds nothing, even before the job cancels it.
            jdbc.update("update rooms set room_status_id = 'READY-hotel-a' where id = 'r103'")
            val hold =
                booking(
                    rooms = listOf("r102"),
                    status = "HOLD",
                    checkIn = START.plus(Duration.ofHours(2)),
                    checkOut = START.plus(Duration.ofHours(4)),
                )
            assertEquals(
                "RESERVATION_OVERLAP",
                legacy("r102", START.plus(Duration.ofHours(3)), START.plus(Duration.ofHours(5)), 409)["code"].asText(),
            )
            clock.now = START.plus(Duration.ofMinutes(31))
            relogin()
            legacy("r102", START.plus(Duration.ofHours(3)), START.plus(Duration.ofHours(5)), 201)
            assertEquals("HOLD", call(get("$base/bookings/$hold"), owner)["status"].asText())

            // Booking counts Guest QR stays in its room-type capacity too: Guest QR stays take r101, r102 and r103.
            val busy = START.plus(Duration.ofHours(3))
            legacy("r103", busy, busy.plus(Duration.ofHours(1)), 201)
            val full =
                call(
                    post("$base/bookings"),
                    clerk,
                    body(listOf(mapOf("roomTypeId" to "type-hotel-a")), busy, busy.plus(Duration.ofHours(1))),
                    409,
                )
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", full["code"].asText())
            assertEquals("type-hotel-a", full["params"]["roomTypeId"].asText())
        }

        @Test fun `a guest asks to check out its own stay only`() {
            // K4: an off-shift staff member who may check out hears nothing while one who may is on shift (B103).
            staff("away", CLERK_PERMISSIONS)
            val mine = booking(rooms = listOf("r101"))
            val theirs = booking(rooms = listOf("r102"))
            val guest =
                checkIn(
                    mine,
                    room(mine),
                    mapOf("people" to listOf(person("Le Van Tam", "012345678909"))),
                )["guestCredential"]["accessToken"].asText()
            val other =
                checkIn(
                    theirs,
                    room(theirs),
                    mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))),
                )["guestCredential"]["accessToken"]
                    .asText()
            call(post("/api/booking/guest/checkout-request"), null, expected = 401)
            assertEquals("BOOKING_FORBIDDEN", call(post("/api/booking/guest/checkout-request"), clerk, expected = 403)["code"].asText())
            call(get("/api/booking/guest/checkout-request"), null, expected = 401)
            assertEquals("BOOKING_FORBIDDEN", call(get("/api/booking/guest/checkout-request"), clerk, expected = 403)["code"].asText())
            // Nothing asked yet: no content.
            assertEquals(0, call(get("/api/booking/guest/checkout-request"), guest, expected = 204).size())
            // A guest token opens no reception endpoint.
            call(post("$base/bookings/$mine/checkout/initiate"), guest, expected = 403)
            call(get("$base/bookings/$theirs/checkout"), guest, expected = 403)

            assertTrue(call(get("$base/bookings/$mine"), clerk)["guestCheckoutRequestedAt"].isNull)
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("GUEST", requested["triggerSource"].asText())
            assertEquals("$START", requested["initiatedAt"].asText())
            clock.now = START.plusSeconds(60)
            assertEquals(requested, call(post("/api/booking/guest/checkout-request"), guest))
            // K4: the on-shift desk that may check out gets one inbox row per request; the viewer and off-shift staff none.
            val notices =
                jdbc.queryForList(
                    "select staff_id, event_id, request_id, params->>'bookingId' booking, params->>'bookingCode' code, " +
                        "params->>'roomCodes' rooms, params->>'bookingRoomId' room from notifications where kind = 'CHECKOUT_REQUESTED'",
                )
            assertEquals(1, notices.size)
            val code = call(get("$base/bookings/$mine"), owner)["code"].asText()
            val checkoutId = jdbc.queryForObject("select id from booking_checkouts where booking_id = ?", String::class.java, mine)
            assertEquals(
                mapOf(
                    "staff_id" to "clerk",
                    "event_id" to "checkout-request:$checkoutId",
                    "request_id" to null,
                    "booking" to mine,
                    "code" to code,
                    "rooms" to "101",
                    "room" to null,
                ),
                notices.single(),
            )
            assertEquals("$START", call(get("$base/bookings/$mine"), clerk)["guestCheckoutRequestedAt"].asText())
            val listed = call(get("$base/bookings?status=CHECKED_IN"), clerk)["items"]
            assertEquals(
                mapOf(mine to "$START", theirs to null),
                listed.associate { it["id"].asText() to it["guestCheckoutRequestedAt"].textValue() },
            )
            // The guest card reads its own request back after a reload; the other stay still has none.
            assertEquals(requested, call(get("/api/booking/guest/checkout-request"), guest))
            call(get("/api/booking/guest/checkout-request"), other, expected = 204)
            val workflow = call(get("$base/bookings/$mine/checkout"), clerk)["checkout"]
            assertEquals("GUEST", workflow["triggerSource"].asText())
            assertTrue(call(get("$base/bookings/$theirs/checkout"), clerk)["checkout"].isNull)
            assertEquals(1, count("select count(*) from booking_checkouts"))
            assertEquals(1, count("select count(*) from booking_history where actor_type = 'GUEST' and booking_id = '$mine'"))
            assertTrue(other.isNotBlank())

            // A Guest QR stay that no booking created has no checkout workflow here.
            val legacy =
                externalPms {
                    call(
                        post("/api/booking/accommodations/hotel-a/reservations"),
                        owner,
                        mapOf("roomId" to "r103", "expiresAt" to "${START.plus(Duration.ofHours(5))}"),
                        201,
                    )["guestCredential"]["accessToken"].asText()
                }
            assertEquals("BOOKING_NOT_FOUND", call(post("/api/booking/guest/checkout-request"), legacy, expected = 404)["code"].asText())
            assertEquals("BOOKING_NOT_FOUND", call(get("/api/booking/guest/checkout-request"), legacy, expected = 404)["code"].asText())
        }

        @Test fun `inspection acceptance receives chat once the inspection is not pending and is idempotent`() {
            staff("desk", CLERK_PERMISSIONS)
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101"))
            val roomId = room(id)
            checkIn(id, roomId, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            step(id, "initiate")
            step(id, "inspection-requested")
            val path = "$base/bookings/$id/checkout/inspection-accepted"
            // An inspection reception sent is not completed by the desk: it waits for housekeeping or is skipped.
            assertEquals("BOOKING_INSPECTION_PENDING", call(post(path), desk, expected = 409)["code"].asText())
            call(get("$base/bookings/$id/rooms/$roomId/checkout-chat"), desk, expected = 204)
            step(id, "inspection-skipped")
            val listed =
                call(
                    get("$base/bookings").param("q", call(get("$base/bookings/$id"), desk)["code"].asText()),
                    desk,
                )["items"].first()
            assertEquals(call(get("$base/bookings/$id"), desk)["rooms"].first()["roomCode"].asText(), listed["roomCodes"].first().asText())
            val accepted = call(post(path), desk)
            assertTrue(accepted["checkout"]["inspectionCompletedAt"].isNull)
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_inspection' and status like 'cancelled%'"))
            val chat = call(get("$base/bookings/$id/rooms/$roomId/checkout-chat"), desk)
            assertEquals("desk", chat["receptionist"]["id"].asText())
            call(post(path), desk)
            assertEquals(chat, call(get("$base/bookings/$id/rooms/$roomId/checkout-chat"), desk))
        }

        @Test fun `starting a checkout creates no inspection and reception sends one task per room only when it chooses`() {
            val id = booking(rooms = listOf("r101", "r102"))
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, row(id, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            val started = step(id, "initiate")["checkout"]
            assertFalse(started["inspectionRequired"].asBoolean())
            assertEquals(0, started["inspectionTaskIds"].size())
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            // Both buttons need the checkout permission only.
            call(post("$base/bookings/$id/checkout/inspection-requested"), viewer, expected = 403)
            call(post("$base/bookings/$id/checkout/inspection-skipped"), viewer, expected = 403)
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))

            val sent = step(id, "inspection-requested")["checkout"]
            assertTrue(sent["inspectionRequired"].asBoolean())
            assertEquals(2, sent["inspectionTaskIds"].size())
            // The first choice stands: a repeat adds neither a task nor a history row.
            assertEquals(sent["inspectionTaskIds"], step(id, "inspection-requested")["checkout"]["inspectionTaskIds"])
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertEquals(
                listOf(mapOf("step" to "inspection_requested", "tasks" to "2")),
                jdbc.queryForList(
                    "select detail->>'step' step, detail->>'inspectionTasks' tasks from booking_history " +
                        "where booking_id = ? and action = 'checkout_step'",
                    id,
                ),
            )
            // A sent inspection holds the checkout until it is done.
            assertEquals("BOOKING_INSPECTION_PENDING", step(id, "charges", mapOf("lines" to emptyList<Any>()), 409)["code"].asText())
        }

        @Test fun `skipping the inspection creates nothing, records nothing, asks no reason and cannot be sent afterwards`() {
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            step(id, "initiate")
            val skipped = step(id, "inspection-skipped")["checkout"]
            assertFalse(skipped["inspectionRequired"].asBoolean())
            assertEquals(0, skipped["inspectionTaskIds"].size())
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertEquals(listOf("checkout_started"), actions(id).filter { it.startsWith("checkout") })
            assertEquals(1, count("select count(*) from booking_checkouts where inspection_skipped_at is not null"))
            // The wizard moves on to the fees: nothing holds them.
            assertEquals(
                "IN_PROGRESS",
                listedStage(row(id, "r101"))["checkoutStage"].asText(),
            )
            // No re-send after a skip, and a repeat skip changes nothing.
            assertFalse(step(id, "inspection-requested")["checkout"]["inspectionRequired"].asBoolean())
            step(id, "inspection-skipped")
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertTrue(
                step(
                    id,
                    "charges",
                    mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true),
                )["checkout"]["chargesRecordedAt"].isTextual,
            )
        }

        @Test fun `skipping while the inspection is pending cancels its tasks and goes on to the fees`() {
            val id = booking(rooms = listOf("r101", "r102"))
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, row(id, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            step(id, "initiate")
            step(id, "inspection-requested")
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection' and status not like 'cancelled%'"))
            val skipped = step(id, "inspection-skipped")["checkout"]
            assertFalse(skipped["inspectionRequired"].asBoolean())
            assertEquals(
                0,
                count("select count(*) from requests where origin = 'checkout_inspection' and status not like 'cancelled%'"),
            )
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection' and status like 'cancelled%'"))
            // The cancelled tasks are not revived by a later send, and the fees are no longer held.
            step(id, "inspection-requested")
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertTrue(
                step(
                    id,
                    "charges",
                    mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true),
                )["checkout"]["chargesRecordedAt"].isTextual,
            )
        }

        @Test fun `recording the fees of a checkout reception never decided counts as skipping, and a finished inspection stays`() {
            val id = booking(rooms = listOf("r101"))
            checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            step(id, "initiate")
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true))
            assertEquals(1, count("select count(*) from booking_checkouts where inspection_skipped_at is not null"))
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))

            val done = booking(rooms = listOf("r102"))
            checkIn(done, row(done, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            step(done, "initiate")
            val task = step(done, "inspection-requested")["checkout"]["inspectionTaskIds"].single().asText()
            jdbc.update("update requests set status = 'completed', owner_staff_id = 'clerk' where id = ?", task)
            // Already inspected: skipping changes nothing, the completed result counts.
            val kept = step(done, "inspection-skipped")["checkout"]
            assertTrue(kept["inspectionCompletedAt"].isTextual)
            assertEquals("completed", jdbc.queryForObject("select status from requests where id = ?", String::class.java, task))
        }

        @Test fun `a single stay chooses its inspection through the reservation checkout`() {
            val received = nativeReservation()
            val id = received["reservation"]["id"].asText()
            val guest = received["guestCredential"]["accessToken"].asText()
            call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            call(post("$base/reservations/$id/checkout/inspection-requested"), viewer, expected = 403)
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_inspection' and status not like 'cancelled%'"))
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertEquals(
                "INSPECTION_PENDING",
                call(post("$base/reservations/$id/checkout"), owner, emptyMap<String, Any>())["state"].asText(),
            )
            call(post("$base/reservations/$id/checkout/inspection-skipped"), owner)
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_inspection' and status like 'cancelled%'"))
            assertNotEquals(
                "INSPECTION_PENDING",
                call(post("$base/reservations/$id/checkout"), owner, emptyMap<String, Any>())["state"].asText(),
            )
            // No re-send after the skip.
            call(post("$base/reservations/$id/checkout/inspection-requested"), owner)
            assertEquals(1, count("select count(*) from requests where origin = 'checkout_inspection'"))
        }

        @Test fun `another receptionist prevents acceptance and rolls back earlier claims`() {
            staff("desk", CLERK_PERMISSIONS)
            staff("otherdesk", CLERK_PERMISSIONS)
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val otherDesk = login("STAFF", "otherdesk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Le Van Nam", "012345678908"))))
            step(id, "initiate")
            call(post("$base/bookings/$id/rooms/$second/checkout-chat/claim"), otherDesk)
            val result = call(post("$base/bookings/$id/checkout/inspection-accepted"), desk, expected = 409)
            assertEquals("BOOKING_CHECKOUT_CHAT_CLAIMED", result["code"].asText())
            call(get("$base/bookings/$id/rooms/$first/checkout-chat"), desk, expected = 204)
        }

        @Test fun `checkout chat requires explicit receptionist claim and isolates guests rooms and tenants`() {
            staff("desk", CLERK_PERMISSIONS + "communication.message.send")
            staff("otherdesk", CLERK_PERMISSIONS + "communication.message.send")
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val otherDesk = login("STAFF", "otherdesk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val guest =
                checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            val otherGuest =
                checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))["guestCredential"]["accessToken"]
                    .asText()
            val chatPath = "$base/bookings/$id/rooms/$first/checkout-chat"
            call(post("$chatPath/claim"), desk, expected = 409)
            assertTrue(call(post("/api/booking/guest/checkout-request"), guest)["chat"].isNull)
            call(get(chatPath), desk, expected = 204)
            call(post("$chatPath/claim"), guest, expected = 403)
            call(post("$chatPath/claim"), owner, expected = 403)
            call(post("$chatPath/claim"), viewer, expected = 403)
            call(post("/api/booking/accommodations/hotel-b/bookings/$id/rooms/$first/checkout-chat/claim"), desk, expected = 404)
            val claimed = call(post("$chatPath/claim"), desk)
            assertEquals("desk", claimed["receptionist"]["id"].asText())
            assertFalse(claimed["readOnly"].asBoolean())
            assertEquals(claimed, call(post("$chatPath/claim"), desk))
            assertEquals("BOOKING_CHECKOUT_CHAT_CLAIMED", call(post("$chatPath/claim"), otherDesk, expected = 409)["code"].asText())
            assertEquals(claimed, call(get("/api/booking/guest/checkout-request"), guest)["chat"])
            call(get("/api/booking/guest/checkout-request"), otherGuest, expected = 204)
            val channel = claimed["channelId"].asText()
            val messages = "/api/communication/accommodations/hotel-a/channels/$channel/messages"
            call(post(messages), guest, mapOf("clientMessageId" to "checkout-guest", "body" to "Tôi cần trả phòng"))
            call(post(messages), desk, mapOf("clientMessageId" to "checkout-desk", "body" to "Tôi đang hỗ trợ"))
            assertEquals(setOf("Tôi cần trả phòng", "Tôi đang hỗ trợ"), call(get(messages), guest).map { it["body"].asText() }.toSet())
            assertEquals(setOf("Tôi cần trả phòng", "Tôi đang hỗ trợ"), call(get(messages), desk).map { it["body"].asText() }.toSet())
            call(get(messages), otherGuest, expected = 403)
            call(post(messages), otherGuest, mapOf("clientMessageId" to "foreign", "body" to "no"), 403)
            call(get(messages), otherDesk, expected = 403)
            call(get("/api/communication/accommodations/hotel-b/channels/$channel/messages"), desk, expected = 404)
            assertEquals(2, count("select count(*) from communication_messages where channel_id = '$channel'"))
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
        }

        @Test fun `competing receptionists claim one checkout conversation atomically`() {
            staff("desk", CLERK_PERMISSIONS)
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101"))
            val roomId = room(id)
            val guest =
                checkIn(id, roomId, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            call(post("/api/booking/guest/checkout-request"), guest)
            val start = CountDownLatch(1)
            val executor = Executors.newFixedThreadPool(2)
            try {
                val results =
                    listOf(clerk, desk).map { token ->
                        executor.submit<Int> {
                            start.await()
                            mvc
                                .perform(
                                    post("$base/bookings/$id/rooms/$roomId/checkout-chat/claim")
                                        .header("Authorization", "Bearer $token"),
                                ).andReturn()
                                .response.status
                        }
                    }
                start.countDown()
                assertEquals(listOf(200, 409), results.map { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }.sorted())
                assertEquals(1, count("select count(*) from booking_checkout_conversations"))
            } finally {
                executor.shutdownNow()
            }
        }

        @Test fun `cancelled checkout chat remains read only and a new request needs a new claim`() {
            staff("desk", CLERK_PERMISSIONS + "communication.message.send")
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101"))
            val roomId = room(id)
            val guest =
                checkIn(id, roomId, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            call(post("/api/booking/guest/checkout-request"), guest)
            val claim = "$base/bookings/$id/rooms/$roomId/checkout-chat/claim"
            val first = call(post(claim), desk)["channelId"].asText()
            val messages = "/api/communication/accommodations/hotel-a/channels/$first/messages"
            call(post(messages), guest, mapOf("clientMessageId" to "before-cancel", "body" to "Xin hỗ trợ"))
            call(post("$base/bookings/$id/checkout/cancel"), clerk)
            call(get("/api/booking/guest/checkout-request"), guest, expected = 204)
            call(get(messages), guest)
            assertFalse(call(get("/api/communication/accommodations/hotel-a/channels/$first"), guest)["active"].asBoolean())
            call(post(messages), guest, mapOf("clientMessageId" to "after-cancel", "body" to "No"), 409)
            clock.now = START.plusSeconds(60)
            assertTrue(call(post("/api/booking/guest/checkout-request"), guest)["chat"].isNull)
            val second = call(post(claim), desk)["channelId"].asText()
            assertFalse(first == second)
            call(post(messages), desk, mapOf("clientMessageId" to "old-generation", "body" to "No"), 409)
            call(
                post("/api/communication/accommodations/hotel-a/channels/$second/messages"),
                guest,
                mapOf("clientMessageId" to "new-generation", "body" to "Xin hỗ trợ lại"),
            )
        }

        @Test fun `guest checkout reads live inspection progress without changing the workflow or exposing staff facts`() {
            val id = booking(rooms = listOf("r101"))
            val guest =
                checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals("BOOKING", requested["progress"]["scope"].asText())
            // The guest's request opens the checkout undecided: reception sends the room to inspection.
            assertFalse(requested["progress"]["inspectionRequired"].asBoolean())
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            step(id, "inspection-requested")
            val progress = call(get("/api/booking/guest/checkout-request"), guest)["progress"]
            assertTrue(progress["inspectionRequired"].asBoolean())
            assertTrue(progress["inspectionCompletedAt"].isNull)
            val task = jdbc.queryForObject("select id from requests where origin = 'checkout_inspection'", String::class.java)!!
            clock.now = START.plusSeconds(60)
            jdbc.update(
                "update requests set status = 'completed', owner_staff_id = 'clerk', updated_at = ? where id = ?",
                Timestamp.from(clock.now),
                task,
            )
            val historyCount = count("select count(*) from booking_history")
            val requestCount = count("select count(*) from requests")
            repeat(2) {
                val current = call(get("/api/booking/guest/checkout-request"), guest)["progress"]
                assertEquals("${clock.now}", current["inspectionCompletedAt"].asText())
                assertTrue(current["chargesRecordedAt"].isNull)
                assertEquals(
                    setOf(
                        "scope",
                        "inspectionRequired",
                        "inspectionCompletedAt",
                        "chargesRecordedAt",
                        "invoicePrintedAt",
                        "keyReturnedAt",
                        "finalizedAt",
                    ),
                    current.fieldNames().asSequence().toSet(),
                )
            }
            assertEquals(historyCount, count("select count(*) from booking_history"))
            assertEquals(requestCount, count("select count(*) from requests"))
            assertEquals(0, count("select count(*) from booking_checkouts where inspection_completed_at is not null"))
        }

        @Test fun `room checkout progress reads only that stays inspection, each one sent by reception`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val firstGuest =
                checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            val secondGuest =
                checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))["guestCredential"]["accessToken"]
                    .asText()
            call(post("/api/booking/guest/checkout-request"), firstGuest)
            call(post("/api/booking/guest/checkout-request"), secondGuest)
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            call(post("$base/reservations/$first/checkout/inspection-requested"), owner)
            call(post("$base/reservations/$second/checkout/inspection-requested"), owner)
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection'"))
            clock.now = START.plusSeconds(60)
            jdbc.update(
                "update requests set status = 'completed', owner_staff_id = 'clerk', updated_at = ? " +
                    "where reservation_id = ? and origin = 'checkout_inspection'",
                Timestamp.from(clock.now),
                first,
            )
            val firstProgress = call(get("/api/booking/guest/checkout-request"), firstGuest)["progress"]
            val secondProgress = call(get("/api/booking/guest/checkout-request"), secondGuest)["progress"]
            assertEquals("ROOM", firstProgress["scope"].asText())
            assertEquals("${clock.now}", firstProgress["inspectionCompletedAt"].asText())
            assertTrue(secondProgress["inspectionCompletedAt"].isNull)
            assertEquals(2, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertEquals(0, count("select count(*) from booking_checkouts"))
            // Each persisted checkout keeps the reception choice made for its own stay.
            val sent = call(get("/api/booking/guest/checkout-request"), secondGuest)["progress"]
            assertTrue(sent["inspectionRequired"].asBoolean())
            assertTrue(sent["inspectionCompletedAt"].isNull)
            call(post("$base/reservations/$second/checkout/inspection-skipped"), owner)
            val skipped = call(get("/api/booking/guest/checkout-request"), secondGuest)["progress"]
            assertFalse(skipped["inspectionRequired"].asBoolean())
            assertTrue(skipped["inspectionCompletedAt"].isNull)
            assertEquals(1, count("select count(*) from requests where reservation_id = '$second' and status like 'cancelled%'"))
            assertEquals(
                "${clock.now}",
                call(get("/api/booking/guest/checkout-request"), firstGuest)["progress"]["inspectionCompletedAt"].asText(),
            )
        }

        @Test fun `guest checkout distinguishes skipped inspection charges and optional invoice from payment`() {
            val id = booking(rooms = listOf("r101"))
            val guest =
                checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            val requested = call(post("/api/booking/guest/checkout-request"), guest)
            assertFalse(requested["progress"]["inspectionRequired"].asBoolean())
            assertTrue(requested["progress"]["inspectionCompletedAt"].isNull)
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true), actor = owner)
            val charged = call(get("/api/booking/guest/checkout-request"), guest)["progress"]
            assertEquals("${clock.now}", charged["chargesRecordedAt"].asText())
            assertTrue(charged["invoicePrintedAt"].isNull)
            assertTrue(charged["keyReturnedAt"].isNull)
            assertTrue(charged["finalizedAt"].isNull)
            assertTrue(call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong() > 0)
            step(id, "invoice-printed")
            assertEquals("${clock.now}", call(get("/api/booking/guest/checkout-request"), guest)["progress"]["invoicePrintedAt"].asText())
        }

        @Test fun `with nobody on shift who may check out, every active holder hears the guest checkout request`() {
            // B103: "away" and the clerk may check out, "gone" may too but is inactive, the viewer may not.
            staff("away", CLERK_PERMISSIONS)
            staff("gone", CLERK_PERMISSIONS)
            jdbc.update("update accommodation_staffs set is_active = false where id = 'gone'")
            val id = booking(rooms = listOf("r101"))
            val guest =
                checkIn(id, room(id), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            // The clerk's shift ends: nobody holding booking.stay.check_out is on duty any more.
            jdbc.update("update staff_work_shifts set ended_at = ? where staff_id = 'clerk'", Timestamp.from(clock.now))
            clock.now = clock.now.plusSeconds(60)
            call(post("/api/booking/guest/checkout-request"), guest)
            assertEquals(
                listOf("away", "clerk"),
                jdbc.queryForList(
                    "select staff_id from notifications where kind = 'CHECKOUT_REQUESTED' order by staff_id",
                    String::class.java,
                ),
            )
        }

        @Test fun `stay endpoints authorize stay inside their accommodation and need StayFlow as the PMS`() {
            val id = booking(rooms = listOf("r101"))
            val row = room(id)
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            call(post("$base/bookings/$id/rooms/$row/check-in"), null, people, 401)
            assertEquals("BOOKING_FORBIDDEN", call(post("$base/bookings/$id/rooms/$row/check-in"), viewer, people, 403)["code"].asText())
            assertEquals(id, call(get("$base/bookings/$id/checkout"), viewer)["bookingId"].asText())
            call(post("$base/bookings/$id/checkout/initiate"), viewer, expected = 403)
            for (step in listOf("charges", "invoice-printed", "key-returned", "finalize")) {
                call(post("$base/bookings/$id/checkout/$step"), viewer, if (step == "charges") emptyMap<String, Any>() else null, 403)
            }
            assertEquals("BOOKING_NOT_FOUND", call(get("$base/bookings/$id/checkout"), otherOwner, expected = 404)["code"].asText())
            call(post("$base/bookings/$id/rooms/$row/check-in"), otherOwner, people, 404)
            call(post("/api/booking/accommodations/hotel-b/bookings/$id/checkout/initiate"), otherOwner, expected = 404)
            call(post("/api/booking/accommodations/hotel-b/bookings/$id/rooms/$row/check-in"), otherOwner, people, 404)
            call(get("/api/booking/accommodations/hotel-b/bookings/$id/checkout"), clerk, expected = 404)
            val ext = "/api/booking/accommodations/hotel-ext/bookings/$id"
            assertEquals("BOOKING_PMS_MODE_EXTERNAL", call(post("$ext/checkout/initiate"), owner, expected = 409)["code"].asText())
            assertEquals("BOOKING_PMS_MODE_EXTERNAL", call(post("$ext/rooms/$row/check-in"), owner, people, 409)["code"].asText())
            assertEquals(0, count("select count(*) from reservations where code is not null"))
            assertEquals("CONFIRMED", call(get("$base/bookings/$id"), owner)["status"].asText())
        }

        @Test fun `a no-show keeping its deposit closes its folio, hold expiry tolerates a closed folio, unassigned rows fill a type`() {
            // (a) A no-show keeps what was paid and owes nothing more, so nothing is left to settle.
            val noShow = booking(rooms = listOf("r101"))
            pay(noShow, 100_000)
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            relogin()
            val kept = call(get("$base/bookings/$noShow"), owner)["folio"]
            assertEquals(listOf(100_000L, 0L), listOf(kept["total"].asLong(), kept["balance"].asLong()))
            assertEquals("CLOSED", kept["status"].asText())

            // (b) A hold whose folio was already closed still expires.
            val hold = booking(rooms = listOf("r102"), status = "HOLD", checkIn = clock.now.plus(Duration.ofHours(1)))
            jdbc.update("update folios set status = 'CLOSED', closed_at = now() where booking_id = ?", hold)
            clock.now = clock.now.plus(Duration.ofMinutes(31))
            assertEquals(1, expireHolds.execute())
            relogin()
            assertEquals("CANCELLED", call(get("$base/bookings/$hold"), owner)["status"].asText())

            // (c) Three bookable rooms of the type (r104 is in maintenance): a fourth unassigned row does not fit.
            val from = clock.now.plus(Duration.ofDays(2))
            val to = from.plus(Duration.ofDays(1))
            val unassigned = List(3) { mapOf("roomTypeId" to "type-hotel-a") }
            call(post("$base/bookings"), clerk, body(unassigned, from, to), 201)
            val full = call(post("$base/bookings"), clerk, body(unassigned.take(1), from, to), 409)
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", full["code"].asText())
            assertEquals("type-hotel-a", full["params"]["roomTypeId"].asText())
            assertEquals(0, full["params"]["available"].asInt())
            call(post("$base/bookings"), clerk, body(listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101")), from, to), 409)
            // Touching stays share no instant.
            call(post("$base/bookings"), clerk, body(unassigned.take(1), to, to.plus(Duration.ofDays(1))), 201)
        }

        @Test fun `a whole no-show keeps everything paid and leaves nothing to refund`() {
            val id = booking(rooms = listOf("r101"))
            pay(id, 600_000)
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            assertEquals(1, markNoShows.execute())
            relogin()
            val noShow = call(get("$base/bookings/$id"), owner)
            assertEquals("NO_SHOW", noShow["status"].asText())
            assertEquals(600_000, noShow["folio"]["total"].asLong())
            assertEquals(0, noShow["folio"]["balance"].asLong())
            assertEquals("CLOSED", noShow["folio"]["status"].asText())
            assertEquals("READY", roomStatus("r101"))
        }

        @Test fun `a declared person already seated under a typed document is not seated in a second room`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val group = group()
            // Reception types Tran Van Minh's card by hand in the first room ...
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            // ... then picks his declared entry for the second room: the same card is the same person.
            val again = mapOf("people" to listOf(mapOf("identityId" to group.identities[1])), "checkinGroupCode" to group.code)
            val duplicate = checkIn(id, row(id, "r102"), again, 409)
            assertEquals("BOOKING_GUEST_ALREADY_ASSIGNED", duplicate["code"].asText())
            assertEquals(row(id, "r101"), duplicate["params"]["bookingRoomId"].asText())
            assertEquals(1, count("select count(*) from guest_common where reservation_id is not null and booking_id = '$id'"))
        }

        @Test fun `selected people enter one reservation and the remaining person stays available`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val group = group()
            checkIn(
                id,
                row(id, "r101"),
                mapOf(
                    "people" to listOf(mapOf("identityId" to group.identities[1])),
                    "checkinGroupCode" to group.code,
                ),
            )
            assertEquals("MEMBER", jdbc.queryForObject("select role from guest_common where id=?", String::class.java, group.identities[1]))
            assertEquals(
                row(id, "r101"),
                jdbc.queryForObject("select reservation_id from guest_common where id=?", String::class.java, group.identities[1]),
            )
            assertNull(jdbc.queryForObject("select reservation_id from guest_common where id=?", String::class.java, group.identities[0]))
            assertEquals(
                "SUBMITTED",
                jdbc.queryForObject("select status from guest_checkin_groups where code=?", String::class.java, group.code),
            )
            checkIn(
                id,
                row(id, "r102"),
                mapOf(
                    "people" to listOf(mapOf("identityId" to group.identities[0])),
                    "checkinGroupCode" to group.code,
                ),
            )
            assertEquals(
                "USED",
                jdbc.queryForObject("select status from guest_checkin_groups where code=?", String::class.java, group.code),
            )
        }

        @Test fun `the selected primary occupant is first regardless of identity storage order`() {
            val id = booking(rooms = listOf("r101"))
            val declared = group()
            val chosen = declared.identities.sortedDescending()
            val result =
                checkIn(
                    id,
                    room(id),
                    mapOf(
                        "people" to chosen.map { mapOf("identityId" to it) },
                        "checkinGroupCode" to declared.code,
                    ),
                )
            val occupants = result["booking"]["rooms"][0]["occupants"]
            assertEquals(chosen.first(), occupants[0]["id"].asText())
            assertTrue(occupants[0]["isPrimary"].asBoolean())
            assertFalse(occupants[1]["isPrimary"].asBoolean())
        }

        @Test fun `a guest erasing data during open stays is overwritten in every stay of that person, never deleted`() {
            val first = booking(rooms = listOf("r101"))
            val second = booking(rooms = listOf("r102"))

            fun typed(document: String) = mapOf("people" to listOf(person("Le Van Tam", document) + ("phone" to "0901234567")))
            val initial = checkIn(first, room(first), typed("012345678909"))["booking"]["rooms"][0]["occupants"][0]
            val sibling = checkIn(second, room(second), typed("012345678902"))["booking"]["rooms"][0]["occupants"][0]
            val profile = initial["guestId"].asText()
            assertEquals(profile, sibling["guestId"].asText())
            val identity = jdbc.queryForObject("select id from guest_common where booking_id = ?", String::class.java, first)!!
            val path = "/api/guest/accommodations/hotel-a/identities/$identity"
            val siblingIdentity = jdbc.queryForObject("select id from guest_common where booking_id = ?", String::class.java, second)!!
            // Asking twice changes nothing the second time. The request is about the person: each of their stays is
            // overwritten and audited once, with its outcome.
            repeat(2) { call(delete("$path/sensitive"), owner, expected = 204) }
            for (row in listOf(identity, siblingIdentity)) {
                assertEquals(
                    listOf("anonymised"),
                    jdbc.queryForList(
                        "select details ->> 'outcome' from hotel_audit_events where action_code = 'guest.identity_deleted' and target_id = ?",
                        String::class.java,
                        row,
                    ),
                )
            }

            // Both open stays still hold their rows: the data is overwritten and marked, not deleted.
            val row = jdbc.queryForMap("select purged_at, anonymised_at, identity_hash from guest_common where id = ?", identity)
            assertNull(row["purged_at"])
            assertNotNull(row["anonymised_at"])
            assertNull(row["identity_hash"])
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = '$identity'"))
            assertNotNull(jdbc.queryForObject("select anonymised_at from guest_common where id = ?", Timestamp::class.java, profile))
            assertNull(jdbc.queryForObject("select phone_hash from guests where id = ?", String::class.java, profile))
            val overwritten = call(get(path), owner)
            assertTrue(overwritten["anonymised"].asBoolean())
            assertFalse(overwritten["purged"].asBoolean())
            assertEquals("Ẩn danh", overwritten["person"]["fullName"].asText())
            assertEquals("000000000000", overwritten["person"]["documentNumber"].asText())
            assertEquals("0000000000", overwritten["person"]["phone"].asText())
            assertTrue(overwritten["person"]["dateOfBirth"].isNull)
            val shared = call(get("/api/guest/accommodations/hotel-a/guests/$profile"), owner)
            assertTrue(shared["anonymised"].asBoolean())
            assertFalse(shared["erased"].asBoolean())
            assertEquals("Ẩn danh", shared["fullName"].asText())
            assertEquals(
                "GUEST_IDENTITY_ANONYMISED",
                call(
                    patch("/api/guest/accommodations/hotel-a/guests/$profile"),
                    owner,
                    mapOf("fullName" to "Le Van Moi"),
                    409,
                )["code"].asText(),
            )
            val corrected = (person("Le Van Tam", "012345678909") - "ageGroup") + ("documentType" to "cccd")
            val correction = mapOf("person" to corrected, "reason" to "Doi chieu")
            assertEquals(
                "GUEST_IDENTITY_ANONYMISED",
                call(put("$path/correction"), owner, correction, 409)["code"].asText(),
            )

            fun occupant(
                booking: String,
                token: String,
            ) = call(get("$base/bookings/$booking"), token)["rooms"][0]["occupants"][0]
            // The stay continues: the overwritten occupant reads its placeholder, and the stay is not "erased".
            assertEquals("Ẩn danh", occupant(first, owner)["fullName"].asText())
            assertFalse(occupant(first, owner)["erased"].asBoolean())
            // The other stay of the same person is overwritten too, and no reader can tell it from the first.
            val other = jdbc.queryForMap("select purged_at, anonymised_at, identity_hash from guest_common where id = ?", siblingIdentity)
            assertNull(other["purged_at"])
            assertNotNull(other["anonymised_at"])
            assertNull(other["identity_hash"])
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = '$siblingIdentity'"))
            assertEquals(
                "Ẩn danh",
                call(get("/api/guest/accommodations/hotel-a/identities/$siblingIdentity"), owner)["person"]["fullName"].asText(),
            )
            // A viewer who may not read names is hidden, not erased.
            for (token in listOf(owner, clerk, viewer)) {
                assertEquals("Ẩn danh", occupant(second, token)["fullName"].asText())
                assertFalse(occupant(second, token)["erased"].asBoolean())
            }
        }

        @Test fun `erasing a person decides each of their stays alone, and another guest on the same booking is untouched`() {
            val shared = booking(rooms = listOf("r101"))
            val open = booking(rooms = listOf("r102"))
            room("r105", "hotel-a", "105", "READY")
            val closed = booking(rooms = listOf("r105"))

            fun typed(document: String) = person("Le Van Tam", document) + ("phone" to "0901234567")
            val companion = person("Pham Thi Lan", "012345678903")
            checkIn(shared, room(shared), mapOf("people" to listOf(typed("012345678909"), companion)))
            checkIn(open, room(open), mapOf("people" to listOf(typed("012345678902"))))
            checkIn(closed, room(closed), mapOf("people" to listOf(typed("012345678905"))))

            fun identities(booking: String) =
                jdbc
                    .queryForList(
                        "select id from guest_common where booking_id = ? and role is not null order by created_at, id",
                        String::class.java,
                        booking,
                    ).filterNotNull()
            val requested =
                identities(shared).first { id ->
                    jdbc.queryForObject("select guest_id from guest_common where id = ?", String::class.java, id) != null
                }
            val bystander = identities(shared).single { it != requested }
            val openIdentity = identities(open).single()
            val closedIdentity = identities(closed).single()
            // Three stays of one person (one profile) and a different person on the first booking.
            assertEquals(
                1,
                count("select count(distinct guest_id) from guest_common where id in ('$requested','$openIdentity','$closedIdentity')"),
            )
            assertNull(jdbc.queryForObject("select guest_id from guest_common where id = ?", String::class.java, bystander))

            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            step(closed, "initiate")
            step(closed, "charges", emptyMap())
            pay(closed, call(get("$base/bookings/$closed/checkout"), owner)["folio"]["balance"].asLong())
            step(closed, "key-returned")
            assertEquals("CHECKED_OUT", step(closed, "finalize")["bookingStatus"].asText())

            // Erase from one open stay: the other open stay is overwritten, the closed one is deleted now.
            call(delete("/api/guest/accommodations/hotel-a/identities/$requested/sensitive"), owner, expected = 204)

            fun state(id: String) =
                jdbc.queryForMap(
                    "select purged_at, anonymised_at, (select count(*) from guest_sensitive where common_id = c.id) as sealed from guest_common c where id = ?",
                    id,
                )
            for (id in listOf(requested, openIdentity)) {
                val row = state(id)
                assertNull(row["purged_at"], id)
                assertNotNull(row["anonymised_at"], id)
                assertEquals(1L, row["sealed"], id)
            }
            val gone = state(closedIdentity)
            assertNotNull(gone["purged_at"])
            assertNull(gone["anonymised_at"])
            assertEquals(0L, gone["sealed"])
            // The other person on the same booking keeps every field.
            val kept = state(bystander)
            assertNull(kept["purged_at"])
            assertNull(kept["anonymised_at"])
            assertEquals(1L, kept["sealed"])
            val companionRecord = call(get("/api/guest/accommodations/hotel-a/identities/$bystander"), owner)
            assertFalse(companionRecord["anonymised"].asBoolean())
            assertEquals("Pham Thi Lan", companionRecord["person"]["fullName"].asText())
            assertEquals("012345678903", companionRecord["person"]["documentNumber"].asText())
            // One audit row per identity touched, each with its own outcome, none for the bystander.
            val outcomes =
                jdbc
                    .queryForList(
                        "select target_id || ':' || (details ->> 'outcome') from hotel_audit_events where action_code = 'guest.identity_deleted'",
                        String::class.java,
                    ).toSet()
            assertEquals(setOf("$requested:anonymised", "$openIdentity:anonymised", "$closedIdentity:purged"), outcomes)
        }

        @Test fun `a fresh declaration still checks in a confirmed booking whose guest asked for erasure`() {
            val first = booking(rooms = listOf("r101"))
            checkIn(first, room(first), mapOf("people" to listOf(person("Le Van Tam", "012345678909") + ("phone" to "0901234567"))))
            val identity = jdbc.queryForObject("select id from guest_common where booking_id = ?", String::class.java, first)!!
            val profile = jdbc.queryForObject("select guest_id from guest_common where id = ?", String::class.java, identity)!!
            // The erased guest's profile is also the booker of a second booking that has not arrived yet.
            val confirmed =
                call(
                    post("$base/bookings"),
                    clerk,
                    body(listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r102")), CHECK_IN, CHECK_OUT) +
                        ("bookerGuestId" to profile),
                    201,
                )["id"].asText()
            call(delete("/api/guest/accommodations/hotel-a/identities/$identity/sensitive"), owner, expected = 204)
            assertNotNull(jdbc.queryForObject("select anonymised_at from guest_common where id = ?", Timestamp::class.java, profile))
            assertEquals("CONFIRMED", jdbc.queryForObject("select status from bookings where id = ?", String::class.java, confirmed))

            // Reception collects a new declaration (no identityId): a new row holding the real data, whose person is not
            // the overwritten one.
            val result = checkIn(confirmed, room(confirmed), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals("CHECKED_IN", jdbc.queryForObject("select status from bookings where id = ?", String::class.java, confirmed))
            val fresh = jdbc.queryForObject("select id from guest_common where booking_id = ?", String::class.java, confirmed)!!
            assertNotEquals(identity, fresh)
            assertNull(jdbc.queryForObject("select anonymised_at from guest_common where id = ?", Timestamp::class.java, fresh))
            val record = call(get("/api/guest/accommodations/hotel-a/identities/$fresh"), owner)
            assertFalse(record["anonymised"].asBoolean())
            assertEquals("012345678909", record["person"]["documentNumber"].asText())
            assertEquals(1, result["booking"]["rooms"][0]["occupants"].size())
        }

        @Test fun `once the stay closes the overwritten data is deleted and every reader says erased, hidden names stay hidden`() {
            val erased = booking(rooms = listOf("r101"))
            val other = booking(rooms = listOf("r102"), checkIn = CHECK_OUT, checkOut = CHECK_OUT.plus(Duration.ofDays(2)))
            checkIn(erased, room(erased), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val identity = jdbc.queryForObject("select id from guest_common where booking_id = ?", String::class.java, erased)!!
            val reservation = jdbc.queryForObject("select id from reservations where booking_id = ?", String::class.java, erased)!!
            call(delete("/api/guest/accommodations/hotel-a/identities/$identity/sensitive"), owner, expected = 204)

            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            step(erased, "initiate")
            step(erased, "charges", emptyMap())
            pay(erased, call(get("$base/bookings/$erased/checkout"), owner)["folio"]["balance"].asLong())
            step(erased, "key-returned")
            assertEquals("CHECKED_OUT", step(erased, "finalize")["bookingStatus"].asText())
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = '$identity'"))

            // A reader who may not see names gets no name but is told nothing was erased; erasure is what changes that.
            fun occupants(includeNames: Boolean) =
                readOccupants.execute(ReservationOccupantsQuery("hotel-a", setOf(reservation), includeNames)).single()
            assertEquals(null to false, occupants(includeNames = false).let { it.fullName to it.erased })
            assertEquals("Ẩn danh" to false, occupants(includeNames = true).let { it.fullName to it.erased })

            clock.now = CHECK_OUT.plus(Duration.ofHours(25))
            relogin()
            assertTrue(purge.execute() > 0)
            for (includeNames in listOf(false, true)) assertEquals(null to true, occupants(includeNames).let { it.fullName to it.erased })
            // Case A: the row is really gone, and the common statistics stay.
            assertEquals(0, count("select count(*) from guest_sensitive where common_id = '$identity'"))
            assertNotNull(jdbc.queryForObject("select purged_at from guest_common where id = ?", Timestamp::class.java, identity))

            for (token in listOf(owner, viewer)) {
                val occupant = call(get("$base/bookings/$erased"), token)["rooms"][0]["occupants"][0]
                assertTrue(occupant["fullName"].isNull)
                assertTrue(occupant["erased"].asBoolean())
            }
            val stay = call(get("$base/reservations/$reservation/management"), owner)["occupants"][0]
            assertTrue(stay["fullName"].isNull)
            assertTrue(stay["erased"].asBoolean())
            // The booker profile outlives the open second booking, so nothing about it is erased yet.
            val summaries = call(get("$base/bookings?from=2026-09-25&to=2026-09-25"), owner)["items"]
            assertFalse(summaries.first { it["id"].asText() == erased }["bookerErased"].asBoolean())
            assertEquals(1, count("select count(*) from guest_sensitive where common_id = 'guest-hotel-a'"))
            assertEquals("CONFIRMED", call(get("$base/bookings/$other"), owner)["status"].asText())
        }

        @Test fun `a guest giving the booker's phone under another name is checked in under a profile of their own`() {
            fun booked(room: String) =
                call(
                    post("$base/bookings"),
                    clerk,
                    body(listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to room)), CHECK_IN, CHECK_OUT) - "bookerGuestId" +
                        ("booker" to mapOf("fullName" to "Tran Nguoi Dat", "phone" to "0907777777")),
                    201,
                )["id"].asText()
            val first = booked("r101")
            val booker = jdbc.queryForObject("select booker_guest_id from bookings where id = ?", String::class.java, first)!!

            // CI-01: the phone alone never makes the person in the room the booker, and the booker keeps no nationality.
            val stranger =
                checkIn(
                    first,
                    room(first),
                    mapOf("people" to listOf(person("Nguyen Van Khach", "012345678909") + ("phone" to "0907777777"))),
                )
            val occupant = stranger["booking"]["rooms"][0]["occupants"][0]
            assertEquals("Nguyen Van Khach", occupant["fullName"].asText())
            val own = occupant["guestId"].asText()
            assertNotEquals(booker, own)
            assertNull(jdbc.queryForObject("select nationality from guests where id = ?", String::class.java, booker))
            assertNull(jdbc.queryForObject("select phone_hash from guests where id = ?", String::class.java, own))

            // The booker in person, phone and name alike, stays on the booker's profile.
            val second = booked("r102")
            val self =
                checkIn(
                    second,
                    room(second),
                    mapOf("people" to listOf(person("tran  nguoi DAT", "012345678902") + ("phone" to "0907777777"))),
                )
            assertEquals(booker, self["booking"]["rooms"][0]["occupants"][0]["guestId"].asText())
        }

        @Test fun `pending reservations stay hidden and check-in activates the same financially referenced row`() {
            val id = booking(rooms = listOf("r101"))
            val pending = room(id)
            assertEquals(1, count("select count(*) from reservations where booking_id = '$id' and code is null"))
            call(get("/api/booking/accommodations/hotel-a/reservations/$pending"), owner, expected = 404)
            val stays = call(get("/api/booking/accommodations/hotel-a/reservations/room-stays?roomIds=r101"), owner)
            assertTrue(stays.isEmpty)
            val before = call(get("$base/bookings/$id"), owner)
            val out = CHECK_OUT.plus(Duration.ofDays(1))
            edit(id, before["version"].asLong(), mapOf("checkOut" to "$out"))
            assertEquals(
                out,
                jdbc.queryForObject("select expires_at from reservations where id = ?", Timestamp::class.java, pending)!!.toInstant(),
            )
            assertEquals(0, finalizeDue.execute())
            assertEquals("READY", roomStatus("r101"))
            val checked = checkIn(id, pending, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(pending, checked["guestCredential"]["reservationId"].asText())
            assertEquals(pending, checked["booking"]["rooms"][0]["reservationId"].asText())
            assertEquals(1, count("select count(*) from reservations where booking_id = '$id'"))
            assertEquals(1, count("select count(*) from folio_charges where type = 'ROOM' and ref_id = '$pending'"))
            assertEquals(1, count("select count(*) from guest_common where reservation_id = '$pending'"))
        }

        @Test fun `expired pending reservations never become stays or checkout tasks`() {
            val id = booking(rooms = listOf("r101"))
            val pending = room(id)
            clock.now = CHECK_OUT.plusSeconds(1)
            relogin()
            assertEquals(0, finalizeDue.execute())
            assertEquals("READY", roomStatus("r101"))
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_finalized'"))
            assertEquals(
                1,
                count("select count(*) from reservations where id = '$pending' and code is null and checkout_finalized_at is null"),
            )
            call(get("/api/booking/accommodations/hotel-a/reservations/$pending"), owner, expected = 404)
            assertTrue(call(get("/api/booking/accommodations/hotel-a/reservations/room-stays?roomIds=r101"), owner).isEmpty)
        }

        @Test fun `failed guest assignment rolls back activation occupancy and all check-in effects`() {
            val id = booking(rooms = listOf("r101"))
            val pending = room(id)
            val declared = group()
            val selected = mapOf("people" to listOf(mapOf("identityId" to declared.identities[0])), "checkinGroupCode" to declared.code)
            jdbc.execute("alter table guest_common add constraint test_reject_booking_assignment check (reservation_id is null)")
            try {
                checkIn(id, pending, selected, 503)
                assertEquals(
                    1,
                    count("select count(*) from reservations where id = '$pending' and code is null and occupancy_applied_at is null"),
                )
                assertEquals(0, count("select count(*) from guest_common where booking_id = '$id'"))
                assertEquals("READY", roomStatus("r101"))
                assertEquals("CONFIRMED", call(get("$base/bookings/$id"), owner)["status"].asText())
                assertEquals(0, count("select count(*) from booking_history where action = 'room_checked_in'"))
                assertEquals(0, count("select count(*) from notifications where kind = 'GUEST_QR_READY'"))
            } finally {
                jdbc.execute("alter table guest_common drop constraint test_reject_booking_assignment")
            }
            assertEquals(pending, checkIn(id, pending, selected)["guestCredential"]["reservationId"].asText())
            assertEquals("OCCUPIED", roomStatus("r101"))
        }

        @Test fun `one declaration can supply separate bookings while an assigned person cannot be reassigned`() {
            val first = booking(rooms = listOf("r101"))
            val second = booking(rooms = listOf("r102"))
            val declared = group()

            fun chosen(index: Int) =
                mapOf(
                    "people" to listOf(mapOf("identityId" to declared.identities[index])),
                    "checkinGroupCode" to declared.code,
                )
            checkIn(first, room(first), chosen(0))
            assertEquals(
                "SUBMITTED",
                jdbc.queryForObject("select status from guest_checkin_groups where code = ?", String::class.java, declared.code),
            )
            checkIn(second, room(second), chosen(0), 409)
            assertEquals(1, count("select count(*) from reservations where code is not null"))
            checkIn(second, room(second), chosen(1))
            assertEquals(
                "USED",
                jdbc.queryForObject("select status from guest_checkin_groups where code = ?", String::class.java, declared.code),
            )
            assertEquals(
                setOf(first, second),
                jdbc
                    .queryForList(
                        "select distinct booking_id from guest_common where checkin_group_id is not null",
                        String::class.java,
                    ).toSet(),
            )
        }

        @Test fun `concurrent check-ins cannot assign the same declared person to two bookings`() {
            val ids = listOf(booking(rooms = listOf("r101")), booking(rooms = listOf("r102")))
            val rows = ids.map(::room)
            val declared = group()
            val payload =
                json.writeValueAsBytes(
                    mapOf(
                        "people" to listOf(mapOf("identityId" to declared.identities[0])),
                        "checkinGroupCode" to declared.code,
                    ),
                )
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val calls =
                    ids.mapIndexed { index, id ->
                        pool.submit<Int> {
                            ready.countDown()
                            check(start.await(20, TimeUnit.SECONDS))
                            mvc
                                .perform(
                                    post("$base/bookings/$id/rooms/${rows[index]}/check-in")
                                        .header("Authorization", "Bearer $clerk")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(payload),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(20, TimeUnit.SECONDS))
                start.countDown()
                assertEquals(listOf(200, 409), calls.map { it.get(30, TimeUnit.SECONDS) }.sorted())
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
            assertEquals(1, count("select count(*) from reservations where code is not null"))
            assertEquals(1, count("select count(*) from guest_common where reservation_id is not null"))
            assertEquals(1, count("select count(*) from booking_history where action = 'room_checked_in'"))
            assertEquals(1, count("select count(*) from bookings where status = 'CONFIRMED'"))
            assertEquals(
                "SUBMITTED",
                jdbc.queryForObject("select status from guest_checkin_groups where code = ?", String::class.java, declared.code),
            )
        }

        @Test fun `an early departure pays the nights slept once confirmed and ends the stay when the guest left`() {
            val out = CHECK_OUT.plus(Duration.ofDays(2))
            val id = booking(rooms = listOf("r101"), checkOut = out)
            val row = row(id, "r101")
            checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(1_500_000, call(get("$base/bookings/$id"), owner)["roomsTotal"].asLong())
            // 2026-09-26 10:00, the standard check-out time: one night slept, two booked nights unused.
            clock.now = START.plus(Duration.ofDays(1))
            relogin()
            val preview = call(get("$base/bookings/$id/checkout"), owner)["earlyDeparture"]
            assertEquals("2026-09-26", preview["departureDate"].asText())
            assertEquals(2, preview["nights"].asInt())
            assertEquals(1_500_000, preview["roomTotal"].asLong())
            assertEquals(500_000, preview["adjustedRoomTotal"].asLong())
            // Decision I9: no room amounts without billing.folio.read.
            assertTrue(call(get("$base/bookings/$id/checkout"), clerk)["earlyDeparture"]["roomTotal"].isNull)

            step(id, "initiate")
            val confirm = step(id, "charges", mapOf("lines" to emptyList<Any>()), 409)
            assertEquals("BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertEquals(2, confirm["params"]["nights"].asInt())
            assertFalse(confirm["params"].has("roomTotal"))
            assertEquals(
                "confirmEarlyDeparture",
                step(id, "charges", mapOf("confirmEarlyDeparture" to "yes"), 400)["params"]["field"].asText(),
            )
            assertEquals(1_500_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true))
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, row),
            )
            val charged = call(get("$base/bookings/$id"), owner)
            assertEquals(500_000, charged["roomsTotal"].asLong())
            assertEquals(500_000, charged["folio"]["total"].asLong())
            assertTrue(call(get("$base/bookings/$id/checkout"), owner)["earlyDeparture"].isNull)
            // Charges recorded again: the nights are already settled, nothing to confirm.
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            assertEquals(500_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())

            pay(id, 500_000)
            step(id, "key-returned")
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            val done = call(get("$base/bookings/$id"), owner)
            assertEquals("${clock.now}", done["checkOut"].asText())
            assertEquals("${clock.now}", done["checkedOutAt"].asText())
            val history =
                jdbc.queryForObject(
                    "select detail::text from booking_history where booking_id = ? and action = 'checked_out'",
                    String::class.java,
                    id,
                )!!
            assertTrue(history.contains("\"scheduledCheckOut\": \"$out\""), history)
            val recorded =
                jdbc.queryForObject(
                    "select detail::text from booking_history where booking_id = ? and action = 'checkout_step' and detail::text like '%earlyDeparture%'",
                    String::class.java,
                    id,
                )!!
            assertTrue(recorded.contains("\"adjustedRoomTotal\": 500000"), recorded)
            // The room is sold again for tonight.
            booking(rooms = listOf("r101"), checkIn = clock.now.plus(Duration.ofHours(1)), checkOut = out)
        }

        @Test fun `the guest who stays a night after the charges pays it when the key comes back`() {
            val id = booking(rooms = listOf("r101"), checkOut = CHECK_OUT.plus(Duration.ofDays(2)))
            val row = row(id, "r101")
            checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            // 2026-09-26 10:00: charges settle the stay to one night, the guest pays it.
            clock.now = START.plus(Duration.ofDays(1))
            relogin()
            step(id, "initiate")
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "confirmEarlyDeparture" to true))
            pay(id, 300_000)
            pay(id, 200_000)
            // 2026-09-27 09:00: the guest slept the night of the 26th and only now hands the key back.
            clock.now = START.plus(Duration.ofDays(2)).minus(Duration.ofHours(1))
            relogin()
            val preview = call(get("$base/bookings/$id/checkout"), owner)["earlyDeparture"]
            assertEquals("2026-09-27", preview["departureDate"].asText())
            assertEquals(-1, preview["nights"].asInt())
            assertEquals(1_000_000, preview["adjustedRoomTotal"].asLong())
            val confirm = step(id, "key-returned", expected = 409)
            assertEquals("BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertEquals(-1, confirm["params"]["nights"].asInt())
            assertEquals(
                "confirmEarlyDeparture",
                step(id, "key-returned", mapOf("confirmEarlyDeparture" to 1), 400)["params"]["field"].asText(),
            )
            assertEquals(500_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())

            // Confirmed: the slept night is charged, and the key waits for its payment.
            val repriced = step(id, "key-returned", mapOf("confirmEarlyDeparture" to true), actor = owner)
            assertTrue(repriced["checkout"]["keyReturnedAt"].isNull)
            assertEquals(500_000, repriced["folio"]["balance"].asLong())
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-26", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, row),
            )
            assertEquals(1_000_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            val recorded =
                jdbc.queryForList(
                    "select detail::text from booking_history where booking_id = ? and action = 'checkout_step' and detail::text like '%earlyDeparture%' order by created_at",
                    String::class.java,
                    id,
                )
            assertEquals(2, recorded.size)
            val last = recorded.last().orEmpty()
            assertTrue(last.contains("\"nights\": -1") && last.contains("\"step\": \"charges\""), last)
            assertEquals("BOOKING_BALANCE_DUE", step(id, "key-returned", expected = 409)["code"].asText())

            pay(id, 500_000)
            assertFalse(step(id, "key-returned")["checkout"]["keyReturnedAt"].isNull)
            // Finalize later the same morning keeps the price the key settled.
            clock.now = clock.now.plus(Duration.ofMinutes(30))
            relogin()
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            assertEquals(1_000_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
        }

        @Test fun `one room of a group checks out alone and the folio closes with the last room`() {
            val out = CHECK_OUT.plus(Duration.ofDays(1))
            val id = booking(rooms = listOf("r101", "r102"), checkOut = out)
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val stay = checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))["booking"]
            val reservation = stay["rooms"].first { it["id"].asText() == second }["reservationId"].asText()
            assertEquals(2_000_000, call(get("$base/bookings/$id"), owner)["roomsTotal"].asLong())
            // 2026-09-26 10:00: r102's guest leaves a night early, at the standard check-out time; r101 stays.
            clock.now = START.plus(Duration.ofDays(1))
            relogin()
            val path = "$base/bookings/$id/rooms/$second/check-out"
            assertEquals("unexpected", call(post(path), clerk, mapOf("unexpected" to 1), 400)["params"]["field"].asText())
            // CO-04: a room leaving alone is never held by an inspection and opens none.
            val confirm = call(post(path), clerk, emptyMap<String, Any>(), 409)
            assertEquals("BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertEquals(1, confirm["params"]["nights"].asInt())
            assertFalse(confirm["params"].has("roomTotal"))
            val priced = call(post(path), owner, emptyMap<String, Any>(), 409)["params"]
            assertEquals(1_000_000, priced["roomTotal"].asLong())
            assertEquals(500_000, priced["adjustedRoomTotal"].asLong())
            call(post(path), viewer, emptyMap<String, Any>(), 403)

            val left = call(post(path), clerk, mapOf("confirmEarlyDeparture" to true))
            assertEquals("CHECKED_IN", left["status"].asText())
            assertEquals("CHECKED_OUT", left["rooms"].first { it["id"].asText() == second }["status"].asText())
            assertEquals("IN_HOUSE", left["rooms"].first { it["id"].asText() == first }["status"].asText())
            assertEquals("DIRTY", roomStatus("r102"))
            assertEquals("OCCUPIED", roomStatus("r101"))
            assertTrue(finalizedAt(reservation) != null)
            val booking = call(get("$base/bookings/$id"), owner)
            assertEquals(1_500_000, booking["roomsTotal"].asLong())
            assertEquals(1_500_000, booking["folio"]["total"].asLong())
            assertEquals("OPEN", booking["folio"]["status"].asText())
            assertTrue("room_checked_out" in actions(id))

            assertEquals("BOOKING_INVALID_STATE", call(post(path), clerk, emptyMap<String, Any>(), 409)["code"].asText())
            val last = call(post("$base/bookings/$id/rooms/$first/check-out"), clerk, emptyMap<String, Any>(), 409)
            assertEquals("LAST_ROOM", last["params"]["reason"].asText())
            // r102 is free from now on.
            booking(rooms = listOf("r102"), checkIn = clock.now.plus(Duration.ofHours(1)), checkOut = out)

            // The last room leaves through the checkout workflow, which inspects it alone.
            step(id, "initiate")
            assertEquals(1, step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].size())
            val started = call(post("$base/bookings/$id/rooms/$first/check-out"), clerk, emptyMap<String, Any>(), 409)
            assertEquals("CHECKOUT_STARTED", started["params"]["reason"].asText())
        }

        @Test fun `one room leaving alone is not held by an inspection and posts its own charges`() {
            // CO-04: a room leaving alone opens no inspection and waits for none; reception chooses one only through
            // the checkout workflow.
            policy("tax.vat", "{\"enabled\":true,\"percent\":8}")
            val id = booking(rooms = listOf("r101", "r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            clock.now = START.plus(Duration.ofDays(1))
            relogin()
            val path = "$base/bookings/$id/rooms/$second/check-out"
            val leave = mapOf("confirmEarlyDeparture" to true)
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertTrue(call(get("$base/bookings/$id/checkout"), clerk)["checkout"].isNull)

            val damage = mapOf("description" to "Vỡ cốc", "quantity" to 1, "unitAmount" to 50_000, "vat" to "NONE")
            val beer = mapOf("description" to "Bia", "quantity" to 2, "unitAmount" to 20_000, "vat" to "FULL_RATE")
            val water = mapOf("description" to "Nước", "quantity" to 1, "unitAmount" to 10_000)
            val withLines = leave + mapOf("lines" to listOf(damage, beer, water))
            // The desk's manual confirmation of an inspection is gone with the policy.
            assertEquals(
                "inspectionNote",
                call(post(path), clerk, leave + ("inspectionNote" to "Đã kiểm tra"), 400)["params"]["field"].asText(),
            )
            val unknown = leave + ("lines" to listOf(damage + ("vat" to "ZERO")))
            assertEquals("lines[0].vat", call(post(path), clerk, unknown, 400)["params"]["field"].asText())
            assertEquals(0, count("select count(*) from folio_charges where type = 'EXTRA'"))
            val left = call(post(path), clerk, withLines)
            assertEquals("CHECKED_OUT", left["rooms"].first { it["id"].asText() == second }["status"].asText())
            // The room's own lines, each with its VAT: none for damage, 10 % for beer, the hotel's 8 % otherwise.
            val roomLines =
                "select description, vat_percent, ref_type, ref_id from folio_charges where type = 'EXTRA' " +
                    "and ref_type = 'ROOM_CHECKOUT_EXTRA' order by ref_id"
            assertEquals(
                listOf(
                    "Vỡ cốc null ROOM_CHECKOUT_EXTRA $second:1",
                    "Bia 10 ROOM_CHECKOUT_EXTRA $second:2",
                    "Nước 8 ROOM_CHECKOUT_EXTRA $second:3",
                ),
                jdbc.queryForList(roomLines).map { "${it["description"]} ${it["vat_percent"]} ${it["ref_type"]} ${it["ref_id"]}" },
            )
            assertEquals(
                mapOf("lines" to "3", "extrasTotal" to "100000"),
                jdbc.queryForMap(
                    "select detail->>'lines' lines, detail->>'extrasTotal' \"extrasTotal\" " +
                        "from booking_history where booking_id = ? and action = 'room_checked_out'",
                    id,
                ),
            )

            // The booking checkout's charges, recorded and recorded over, never replace the room's lines.
            step(id, "initiate")
            val charges = mapOf("lines" to listOf(water + ("bookingRoomId" to first)), "confirmEarlyDeparture" to true)
            step(id, "charges", charges, actor = owner)
            step(id, "charges", charges + ("lines" to emptyList<Any>()), actor = owner)
            assertEquals(3, count("select count(*) from folio_charges where type = 'EXTRA'"))
            assertEquals(3, count("select count(*) from folio_charges where ref_type = 'ROOM_CHECKOUT_EXTRA'"))
        }

        @Test fun `a group whose last room never arrived drops it, keeps its share of the deposit and then checks out`() {
            val id = booking(rooms = listOf("r101", "r103"))
            val stayed = row(id, "r101")
            val absent = row(id, "r103")
            checkIn(id, stayed, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            pay(id, 400_000)
            val before = call(get("$base/bookings/$id"), owner)
            val fee = 200_000L

            // The room never checked in blocks both exits and says so (no misleading bare 409).
            val alone = call(post("$base/bookings/$id/rooms/$stayed/check-out"), clerk, emptyMap<String, Any>(), 409)["params"]
            assertEquals("LAST_ROOM", alone["reason"].asText())
            assertEquals(1, alone["pendingRooms"].asInt())
            val blocked = step(id, "initiate", expected = 409)
            assertEquals("BOOKING_INVALID_STATE", blocked["code"].asText())
            assertEquals("ROOM_PENDING", blocked["params"]["reason"].asText())
            assertEquals(absent, blocked["params"]["bookingRoomId"].asText())
            assertEquals(1, blocked["params"]["pendingRooms"].asInt())

            // The desk drops it as any pending room of an in-house booking: cancelled, its share of the deposit on the folio.
            val dropped = edit(id, before["version"].asLong(), mapOf("rooms" to listOf(mapOf("bookingRoomId" to stayed))))
            assertEquals("CANCELLED", dropped["rooms"].first { it["id"].asText() == absent }["status"].asText())
            assertEquals("CHECKED_IN", dropped["status"].asText())
            val charged = call(get("$base/bookings/$id"), owner)
            assertEquals(charged["roomsTotal"].asLong() + fee, charged["folio"]["total"].asLong())
            assertEquals(
                fee,
                jdbc.queryForObject(
                    "select sum(c.amount) from folio_charges c join folios f on f.id = c.folio_id " +
                        "where f.booking_id = ? and c.description = 'Phí hủy phòng'",
                    Long::class.java,
                    id,
                ),
            )

            assertEquals(0, step(id, "initiate")["checkout"]["inspectionTaskIds"].size())
            assertEquals(1, step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].size())
        }

        @Test fun `group guests cancel their own canonical departure independently and the last guest retains whole booking checkout`() {
            val id = booking(rooms = listOf("r101", "r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val stayer =
                checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))[
                    "guestCredential",
                ]["accessToken"].asText()
            val leaver =
                checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))[
                    "guestCredential",
                ]["accessToken"].asText()
            clock.now = START.plus(Duration.ofDays(1))
            relogin()
            val requested = call(post("/api/booking/guest/checkout-request"), leaver)
            assertEquals("ROOM", requested["progress"]["scope"].asText())
            assertEquals(listOf(id), call(get("$base/bookings?checkoutPending=true"), clerk)["items"].map { it["id"].asText() })
            assertEquals(0, count("select count(*) from requests where origin='checkout_inspection'"))
            call(post("$base/reservations/$second/checkout/inspection-requested"), owner)
            assertEquals(
                listOf(second),
                jdbc.queryForList("select reservation_id from requests where origin='checkout_inspection'", String::class.java),
            )
            assertEquals(1, count("select count(*) from notifications where kind='CHECKOUT_REQUESTED'"))
            assertEquals(
                second,
                jdbc.queryForObject(
                    "select params->>'reservationId' from notifications where kind='CHECKOUT_REQUESTED'",
                    String::class.java,
                ),
            )
            clock.now = clock.now.plusSeconds(60)
            // The same request, now showing the inspection reception sent the room to.
            val replayed = call(post("/api/booking/guest/checkout-request"), leaver)
            assertEquals(requested["initiatedAt"], replayed["initiatedAt"])
            assertTrue(replayed["progress"]["inspectionRequired"].asBoolean())
            assertEquals(1, count("select count(*) from notifications where kind='CHECKOUT_REQUESTED'"))
            call(get("/api/booking/guest/checkout-request"), stayer, expected = 204)
            call(post("/api/booking/guest/checkout-request"), stayer)
            call(post("$base/reservations/$first/checkout/inspection-requested"), owner)
            for (reservation in listOf(first, second)) {
                assertEquals(
                    "INSPECTION_PENDING",
                    call(post("$base/reservations/$reservation/checkout"), owner, emptyMap<String, Any>())["state"].asText(),
                )
            }
            val cancel = "$base/reservations/$second/checkout/cancel"
            call(post(cancel), viewer, expected = 403)
            call(post(cancel), clerk, expected = 204)
            call(post(cancel), clerk, expected = 204)
            assertEquals(
                listOf(first),
                call(get("$base/reservations/managed?checkoutPending=true"), owner)["items"].map { it["id"].asText() },
            )
            call(get("/api/booking/guest/checkout-request"), leaver, expected = 204)
            call(get("/api/booking/guest/checkout-request"), stayer)
            assertEquals(1, count("select count(*) from requests where reservation_id='$second' and status='cancelled_by_reception'"))
            call(post("$base/reservations/$first/checkout/cancel"), clerk, expected = 204)
            assertTrue(call(get("$base/bookings/$id"), clerk)["rooms"].all { it["checkoutRequestedAt"].isNull })
            clock.now = clock.now.plusSeconds(60)
            call(post("/api/booking/guest/checkout-request"), leaver)
            call(post("$base/reservations/$second/checkout/inspection-requested"), owner)
            completeInspection(second)
            assertEquals(
                "CHECKED_OUT",
                call(
                    post("$base/reservations/$second/checkout"),
                    owner,
                    noFeeReview() + mapOf("keyReturned" to true, "confirmEarlyDeparture" to true),
                )["state"].asText(),
            )
            assertEquals("GUEST", call(post("/api/booking/guest/checkout-request"), stayer)["triggerSource"].asText())
            assertEquals("GUEST", call(get("$base/bookings/$id/checkout"), clerk)["checkout"]["triggerSource"].asText())
            val blocked = call(post("$base/reservations/$first/checkout"), owner, emptyMap<String, Any>(), 409)
            assertEquals("RESERVATION_BOOKING_CHECKOUT_STARTED", blocked["code"].asText())
        }

        @Test fun `an after-midnight day stay regains missing nights when checkout is cancelled`() {
            restoredAfterMidnight("DAY")
        }

        @Test fun `an extended overnight stay regains missing nights when checkout is cancelled`() {
            restoredAfterMidnight("OVERNIGHT")
        }

        private fun restoredAfterMidnight(plan: String) {
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            clock.now = Instant.parse("2026-09-25T19:00:00Z") // 02:00 local, still the night of September 25.
            relogin()
            val index = if (plan == "DAY") 0 else 1
            val roomId = if (index == 0) "r101" else "r102"
            val originalEnd = Instant.parse("2026-09-26T05:00:00Z")
            val departure = Instant.parse("2026-09-28T05:00:00Z")
            val created =
                call(
                    post("$base/bookings/walk-in"),
                    owner,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkOut" to "$originalEnd",
                        "ratePlan" to plan,
                        "rooms" to listOf(mapOf("roomId" to roomId)),
                    ),
                    201,
                )
            val id = created["id"].asText()
            val bookingRoom = created["rooms"][0]["id"].asText()
            checkIn(id, bookingRoom, mapOf("people" to listOf(person("Regression Guest", "01234567890$index"))))
            val before = call(get("$base/bookings/$id"), owner)
            edit(id, before["version"].asLong(), mapOf("checkOut" to "$departure"))
            val extended = call(get("$base/bookings/$id"), owner)
            val expected = if (plan == "DAY") 1_500_000L else 1_300_000L
            assertEquals(expected, extended["roomsTotal"].asLong())
            val dates = jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, bookingRoom)
            // A later season change on the retained first night must never reprice that stored date.
            jdbc.update(
                "insert into seasonal_price_rules(id,accommodation_id,name,from_date,to_date,delta_pct,is_active,created_at,updated_at) " +
                    "values ('retained-night','hotel-a','Later season','2026-09-25','2026-09-25',50,true,now(),now())",
            )
            // A payment and unrelated charge must survive both room repricings.
            pay(id, 100_000)
            step(id, "initiate")
            step(
                id,
                "charges",
                mapOf(
                    "confirmEarlyDeparture" to true,
                    "lines" to listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 50_000)),
                ),
            )
            assertEquals(if (plan == "DAY") 500_000L else 300_000L, call(get("$base/bookings/$id"), owner)["roomsTotal"].asLong())
            val cancelled = step(id, "cancel")
            assertTrue(cancelled["checkout"].isNull)
            val restored = call(get("$base/bookings/$id"), owner)
            assertEquals(expected, restored["roomsTotal"].asLong())
            assertEquals(plan, restored["rooms"][0]["ratePlan"].asText())
            assertEquals("$departure", restored["checkOut"].asText())
            assertEquals(expected + 50_000, restored["folio"]["total"].asLong())
            assertEquals(100_000, restored["folio"]["paid"].asLong())
            assertEquals(
                dates,
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, bookingRoom),
            )
            step(id, "cancel")
            assertEquals(expected, call(get("$base/bookings/$id"), owner)["roomsTotal"].asLong())
        }

        @Test fun `a booking stay left on past its check-out pays each night slept and the late hours without any confirmation`() {
            // Owner decision: from extensionRequiredAfterHours (24) late, checkout proceeds to the real departure.
            surchargePolicy(autoApply = true)
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            assertEquals(1_000_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            // Due 2026-09-26 10:00; left 2026-09-28 13:00: two nights (26th, 27th) and three hours.
            clock.now = CHECK_OUT.plus(Duration.ofDays(2)).plus(Duration.ofHours(3))
            relogin()
            step(id, "initiate")

            val read = call(get("$base/bookings/$id/checkout"), owner)
            assertTrue(read["earlyDeparture"].isNull)
            val rooms = read["lateSurcharge"]["rooms"]
            assertEquals(2, rooms.size())
            for (room in rooms) {
                val overdue = room["overdue"]
                assertEquals("$CHECK_OUT", overdue["scheduledCheckOut"].asText())
                assertEquals("${clock.now}", overdue["departureAt"].asText())
                assertEquals(300_000, overdue["lateAmount"].asLong())
                assertEquals(listOf("2026-09-26", "2026-09-27"), overdue["nights"].map { it["date"].asText() })
                assertEquals(listOf(500_000L, 500_000L), overdue["nights"].map { it["amount"].asLong() })
                // The three hours left after the nights run through the same tiers, from 2026-09-28 10:00.
                assertEquals("HOURLY", room["tier"].asText())
                assertEquals(300_000, room["amount"].asLong())
            }
            // Decision I9: nobody without billing.folio.read sees the prices, only the nights.
            val hidden = call(get("$base/bookings/$id/checkout"), clerk)["lateSurcharge"]["rooms"][0]["overdue"]["nights"]
            assertEquals(2, hidden.size())
            assertTrue(hidden.all { it["amount"].isNull })
            assertTrue(call(get("$base/bookings/$id/checkout"), clerk)["lateSurcharge"]["rooms"][0]["overdue"]["lateAmount"].isNull)

            // The fee step is the confirmation: no extension, and no early-departure confirmation either.
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            val total = 2L * (1_500_000 + 300_000)
            val charged = call(get("$base/bookings/$id"), owner)
            assertEquals(2L * 1_500_000, charged["roomsTotal"].asLong())
            assertEquals(total, charged["folio"]["total"].asLong())
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-26", "amount": 500000}, {"date": "2026-09-27", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, first),
            )
            val recorded =
                jdbc.queryForList(
                    "select detail::text from booking_history where booking_id = ? and action = 'checkout_step' order by created_at",
                    String::class.java,
                    id,
                )
            assertTrue(recorded.last().orEmpty().contains("overdueNights"), recorded.last())
            // Recording again prices nothing twice, and the nights stay a settled departure.
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            assertEquals(total, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertTrue(call(get("$base/bookings/$id/checkout"), owner)["earlyDeparture"].isNull)

            pay(id, total)
            assertFalse(step(id, "key-returned")["checkout"]["keyReturnedAt"].isNull)
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            assertEquals(total, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertEquals(2, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
        }

        @Test fun `cancelling the checkout of a stay left on gives the overdue nights back`() {
            surchargePolicy(autoApply = true)
            val id = booking(rooms = listOf("r101"))
            val first = row(id, "r101")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            clock.now = CHECK_OUT.plus(Duration.ofHours(30))
            relogin()
            step(id, "initiate")
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            assertEquals(
                2,
                jdbc.queryForObject("select jsonb_array_length(priced_dates) from reservations where id = ?", Int::class.java, first),
            )
            assertTrue(step(id, "cancel")["checkout"].isNull)
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, first),
            )
            assertEquals(500_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
        }

        @Test fun `one room left on past the booking check-out pays its nights when it leaves alone`() {
            surchargePolicy(autoApply = true)
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            clock.now = CHECK_OUT.plus(Duration.ofDays(2)).plus(Duration.ofHours(3))
            relogin()
            val path = "$base/bookings/$id/rooms/$second/check-out"
            // No early-departure confirmation: the nights slept are not an early departure.
            val left = call(post(path), clerk, emptyMap<String, Any>())
            assertEquals("CHECKED_OUT", left["rooms"].first { it["id"].asText() == second }["status"].asText())
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-26", "amount": 500000}, {"date": "2026-09-27", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, second),
            )
            assertEquals(500_000L + 1_500_000L + 300_000L, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
        }

        /** An HOUR package booked for [CHECK_IN] to [CHECK_OUT] (extra hour 50 000, overnight 300 000, day 500 000), in house. */
        private fun hourStayInHouse(): Pair<String, String> {
            val id = booking(rooms = listOf("r101"))
            val first = row(id, "r101")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            jdbc.update("update reservations set rate_plan = 'HOUR' where id = ?", first)
            return id to first
        }

        private fun leaveAt(
            id: String,
            at: Instant,
        ) {
            clock.now = at
            relogin()
            step(id, "initiate")
        }

        @Test fun `an hourly stay leaving late pays extra hours then one overnight and never has to be extended`() {
            surchargePolicy(autoApply = true)
            val (id, _) = hourStayInHouse()
            // Due 2026-09-26 10:00; at 13:00 it is three hours late (extra hour 50 000).
            leaveAt(id, CHECK_OUT.plus(Duration.ofHours(3)))
            val hours = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]
            assertEquals("HOURLY", hours["tier"].asText())
            assertEquals(150_000, hours["amount"].asLong())
            assertTrue(hours["rooms"][0]["overdue"].isNull)
            // At 20:00 ten extra hours (500 000) would pass the overnight price: level 0 is capped at it.
            clock.now = CHECK_OUT.plus(Duration.ofHours(10))
            relogin()
            val capped = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]
            assertEquals("HOURLY", capped["tier"].asText())
            assertEquals(300_000, capped["amount"].asLong())
            // At 09:00 the next day it is past the 22:00 overnight start: one overnight price, and no extension.
            clock.now = CHECK_OUT.plus(Duration.ofHours(23))
            relogin()
            val overnight = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]
            assertEquals("OVERNIGHT", overnight["tier"].asText())
            assertEquals(300_000, overnight["amount"].asLong())
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            assertEquals(500_000L + 300_000L, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
        }

        @Test fun `an hourly stay a day late pays a day as a night and the rest from the next level 0`() {
            surchargePolicy(autoApply = true)
            val (id, first) = hourStayInHouse()
            // Due 2026-09-26 10:00; at 2026-09-27 11:00 it is 25 hours late: one day (the 27th) and one extra hour.
            leaveAt(id, CHECK_OUT.plus(Duration.ofHours(25)))
            val read = call(get("$base/bookings/$id/checkout"), owner)
            assertTrue(read["earlyDeparture"].isNull)
            val room = read["lateSurcharge"]["rooms"][0]
            assertEquals("HOURLY", room["tier"].asText())
            assertEquals(50_000, room["amount"].asLong())
            assertEquals(listOf("2026-09-27"), room["overdue"]["nights"].map { it["date"].asText() })
            assertEquals(listOf(500_000L), room["overdue"]["nights"].map { it["amount"].asLong() })
            assertEquals(50_000, room["overdue"]["lateAmount"].asLong())
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            val total = 500_000L + 500_000L + 50_000L
            val charged = call(get("$base/bookings/$id"), owner)
            assertEquals(1_000_000, charged["roomsTotal"].asLong())
            assertEquals(total, charged["folio"]["total"].asLong())
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-27", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, first),
            )
            // Recording again prices nothing twice; cancelling the checkout gives the day and the hour back.
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            assertEquals(total, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertTrue(step(id, "cancel")["checkout"].isNull)
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, first),
            )
            assertEquals(500_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
        }

        @Test fun `waiving the late surcharge of an hourly stay keeps the days it slept as room money`() {
            surchargePolicy(autoApply = false)
            val (id, _) = hourStayInHouse()
            leaveAt(id, CHECK_OUT.plus(Duration.ofHours(25)))
            val asked = step(id, "charges", mapOf("lines" to emptyList<Any>()), 409, owner)
            assertEquals("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", asked["code"].asText())
            assertEquals(50_000, asked["params"]["amount"].asLong())
            step(id, "charges", mapOf("lines" to emptyList<Any>(), "applyLateSurcharge" to false), actor = owner)
            val waived = call(get("$base/bookings/$id"), owner)
            assertEquals(1_000_000, waived["roomsTotal"].asLong())
            assertEquals(1_000_000, waived["folio"]["total"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
        }

        @Test fun `the desk cancels a paid checkout before key return and the guests stay on as booked`() {
            // BK26-0049: the guests announced an early departure, then stayed. B74: leaving a day early is still late
            // after the standard check-out of that day, here two hours (auto-applied), for each of the two rooms.
            surchargePolicy(autoApply = true)
            val id = booking(rooms = listOf("r101", "r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            val booked = call(get("$base/bookings/$id"), owner)
            assertEquals(2_000_000, booked["folio"]["total"].asLong())
            clock.now = START.plus(Duration.ofDays(1)).plus(Duration.ofHours(2))
            relogin()
            step(id, "initiate")
            val tasks = step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].map { it.asText() }
            assertEquals(2, tasks.size)
            tasks.forEach { jdbc.update("update requests set status = 'completed', owner_staff_id = 'clerk' where id = ?", it) }
            val late = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]
            assertEquals("HOURLY", late["tier"].asText())
            assertEquals(400_000, late["amount"].asLong())
            assertEquals(
                listOf(listOf(first, "101", "200000"), listOf(second, "102", "200000")),
                late["rooms"].map { room -> listOf(room["bookingRoomId"], room["roomCode"], room["amount"]).map { it.asText() } },
            )
            val lines = listOf(mapOf("description" to "Minibar", "quantity" to 1, "unitAmount" to 50_000, "bookingRoomId" to first))
            step(id, "charges", mapOf("lines" to lines, "confirmEarlyDeparture" to true))
            assertEquals(1_000_000 + 50_000 + 400_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            assertEquals(
                setOf(first, second),
                jdbc.queryForList("select ref_id from folio_charges where ref_type = 'LATE_CHECK_OUT'", String::class.java).toSet(),
            )
            pay(id, 1_450_000)

            val cancelled = step(id, "cancel")
            assertTrue(cancelled["checkout"].isNull)
            assertEquals("CHECKED_IN", cancelled["bookingStatus"].asText())
            // Both inspected rooms remain completed.
            assertEquals(
                listOf("completed", "completed"),
                tasks.map { jdbc.queryForObject("select status from requests where id = ?", String::class.java, it) },
            )
            // The nights come back, the late surcharge goes, the minibar stays on the folio as an ordinary line.
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000}, {"date": "2026-09-26", "amount": 500000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, first),
            )
            val stayed = call(get("$base/bookings/$id"), owner)
            assertEquals(2_000_000, stayed["roomsTotal"].asLong())
            assertEquals(2_000_000 + 50_000, stayed["folio"]["total"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where ref_type = 'LATE_CHECK_OUT'"))
            assertEquals(1, count("select count(*) from folio_charges where type = 'EXTRA' and ref_type is null"))
            assertEquals(0, count("select count(*) from booking_checkouts"))
            val history =
                jdbc.queryForObject(
                    "select detail::text from booking_history where booking_id = ? and action = 'checkout_cancelled'",
                    String::class.java,
                    id,
                )!!
            assertTrue(history.contains("\"inspectionTasksCancelled\": 0") && history.contains("\"keyReturned\": false"), history)
            // A repeat changes nothing.
            assertTrue(step(id, "cancel")["checkout"].isNull)
            assertEquals(1, actions(id).count { it == "checkout_cancelled" })

            // The next checkout reuses both completed inspections, with new charges on the next departure.
            step(id, "initiate")
            val again = step(id, "inspection-requested")["checkout"]["inspectionTaskIds"].map { it.asText() }
            assertTrue(tasks[0] in again)
            assertTrue(tasks[1] in again)
            assertEquals(2, again.size)
            assertEquals("RECEPTION", step(id, "initiate")["checkout"]["triggerSource"].asText())
        }

        @Test fun `every room of a group leaving late pays its own surcharge capped at its own night`() {
            // Mews charges a late check-out fee per reservation: a standard r101 (500 000 a night) and a deluxe r105
            // (800 000) leave together four hours after the standard check-out, half a night each on its own line.
            surchargePolicy(autoApply = false)
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-deluxe','hotel-a','DLX','Deluxe',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values ('rate-deluxe','hotel-a','type-deluxe',800000,100000,50000,300000,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','type-deluxe','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            val rooms =
                listOf(
                    mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101"),
                    mapOf(
                        "roomTypeId" to "type-deluxe",
                        "roomId" to "r105",
                    ),
                )
            val id = call(post("$base/bookings"), clerk, body(rooms, CHECK_IN, CHECK_OUT), 201)["id"].asText()
            val standard = row(id, "r101")
            val deluxe = row(id, "r105")
            checkIn(id, standard, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, deluxe, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            assertEquals(1_300_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())
            clock.now = CHECK_OUT.plus(Duration.ofHours(4))
            relogin()
            step(id, "initiate")

            val late = call(get("$base/bookings/$id/checkout"), owner)["lateSurcharge"]
            assertEquals(listOf("HALF_DAY", "650000"), listOf(late["tier"], late["amount"]).map { it.asText() })
            assertEquals(
                mapOf(standard to listOf("101", "HALF_DAY", "250000"), deluxe to listOf("105", "HALF_DAY", "400000")),
                late["rooms"].associate { room ->
                    room["bookingRoomId"].asText() to listOf(room["roomCode"], room["tier"], room["amount"]).map { it.asText() }
                },
            )
            // The desk applies or waives the rooms' total once.
            val none = mapOf("lines" to emptyList<Any>())
            val confirm = step(id, "charges", none, 409, owner)
            assertEquals("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", confirm["code"].asText())
            assertEquals(650_000, confirm["params"]["amount"].asLong())
            step(id, "charges", none + ("applyLateSurcharge" to true))
            // Recorded again, the lines are replaced, not added.
            step(id, "charges", none + ("applyLateSurcharge" to true))
            val surcharges = "select ref_id, amount from folio_charges where type = 'SURCHARGE' and ref_type = 'LATE_CHECK_OUT'"
            assertEquals(
                mapOf(standard to 250_000L, deluxe to 400_000L),
                jdbc.queryForList(surcharges).associate { it["ref_id"] as String to (it["amount"] as Number).toLong() },
            )
            pay(id, 1_950_000)
            step(id, "key-returned")
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())
            val closed = call(get("$base/bookings/$id"), owner)["folio"]
            assertEquals(listOf("CLOSED", "1950000", "0"), listOf(closed["status"], closed["total"], closed["balance"]).map { it.asText() })
            val recorded =
                "select detail->'lateSurchargeRooms'->>? from booking_history where booking_id = ? and detail->>'step' = 'charges' " +
                    "order by created_at desc limit 1"
            assertEquals("400000", jdbc.queryForObject(recorded, String::class.java, deluxe, id))
        }

        @Test fun `room move rejects insufficient occupant capacity without changing the stay or creating cleaning`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-single','hotel-a','SGL','Single',1,0,1,0,now(),now())",
            )
            jdbc.update("update rooms set room_type_id = 'type-single' where id = 'r102'")
            val id = booking(rooms = listOf("r101"))
            val row = row(id, "r101")
            checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"), person("Le Thi An", "012345678908"))))
            val tasksBefore = count("select count(*) from requests")
            val failure =
                call(
                    post("$base/bookings/$id/rooms/$row/move"),
                    clerk,
                    mapOf("roomId" to "r102", "reason" to "Quieter room"),
                    409,
                )
            assertEquals("BOOKING_ROOM_CAPACITY_EXCEEDED", failure["code"].asText())
            assertEquals(1, failure["params"]["maxAdult"].asInt())
            assertEquals("r101", call(get("$base/bookings/$id"), owner)["rooms"][0]["roomId"].asText())
            assertEquals(tasksBefore, count("select count(*) from requests"))
            assertEquals("READY-hotel-a", jdbc.queryForObject("select room_status_id from rooms where id = 'r102'", String::class.java))
        }

        @Test fun `an in-house guest moves to a clean room, keeps the rate or re-rates the nights ahead`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-deluxe','hotel-a','DLX','Deluxe',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values ('rate-deluxe','hotel-a','type-deluxe',800000,100000,50000,300000,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','type-deluxe','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            val id = booking(rooms = listOf("r101"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val row = row(id, "r101")
            val reservation =
                checkIn(id, row, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["booking"]["rooms"][0]["reservationId"]
                    .asText()
            val path = "$base/bookings/$id/rooms/$row/move"
            assertEquals("reason", call(post(path), clerk, mapOf("roomId" to "r102"), 400)["params"]["field"].asText())
            assertEquals("roomId", call(post(path), clerk, mapOf("roomId" to "r101", "reason" to "x"), 400)["params"]["field"].asText())
            assertEquals(
                "BOOKING_ROOM_NOT_READY",
                call(post(path), clerk, mapOf("roomId" to "r103", "reason" to "x"), 409)["code"].asText(),
            )
            val sameType = mapOf("roomId" to "r102", "reason" to "x", "rerate" to true)
            assertEquals("rerate", call(post(path), clerk, sameType, 400)["params"]["field"].asText())
            call(post(path), viewer, mapOf("roomId" to "r102", "reason" to "x"), 403)
            // The stay's open requests (one waiting, one a housekeeper holds) follow the guest; a finished request and
            // the room's own maintenance stay with the old room.
            listOf(
                listOf("req-waiting", reservation, "broadcasted", null, null),
                listOf("req-held", reservation, "claimed", "clerk", null),
                listOf("req-done", reservation, "completed", "clerk", null),
                listOf("req-repair", null, "broadcasted", null, "clerk"),
            ).forEach { (id, stay, status, holder, creator) ->
                jdbc.update(
                    "insert into requests(id,accommodation_id,room_id,reservation_id,category,content,status,created_by_staff_id," +
                        "origin,owner_staff_id,created_at,updated_at) values (?,'hotel-a','r101',?,'supplies','Two towels',?,?," +
                        "'manual',?,now(),now())",
                    id,
                    stay,
                    status,
                    creator,
                    holder,
                )
            }
            // REQ-07: the waiting offer (push still pending), the read hand-over and the maintenance offer all name room 101.
            listOf(
                listOf("n-waiting", "req-waiting", "TASK_AVAILABLE", "PENDING", null),
                listOf("n-held", "req-held", "TASK_ASSIGNED", "DONE", START),
                listOf("n-repair", "req-repair", "TASK_AVAILABLE", "PENDING", null),
            ).forEach { (id, task, kind, push, read) ->
                jdbc.update(
                    "insert into notifications(id,accommodation_id,request_id,staff_id,event_id,kind,title,body,push_status,expires_at," +
                        "next_attempt_at,created_at,read_at,params) values (?,'hotel-a',?,'clerk',?,?,'Room 101','Two towels',?,?,now()," +
                        "now(),?,'{\"roomCode\":\"101\",\"title\":\"Two towels\"}'::jsonb)",
                    id,
                    task,
                    "event-$id",
                    kind,
                    push,
                    Timestamp.from(START.plus(Duration.ofHours(1))),
                    (read as Instant?)?.let(Timestamp::from),
                )
            }

            val moved = call(post(path), clerk, mapOf("roomId" to "r102", "reason" to "Air conditioner broken"))
            // The moved tasks' notices name the new room, read or not, with no new push; the old room's own work keeps 101.
            assertEquals(
                mapOf("n-waiting" to "102", "n-held" to "102", "n-repair" to "101"),
                jdbc
                    .queryForList("select id, params->>'roomCode' as room from notifications where id like 'n-%'")
                    .associate { it["id"] to it["room"] },
            )
            assertEquals(
                listOf("PENDING", "DONE"),
                listOf("n-waiting", "n-held").map {
                    jdbc.queryForObject("select push_status from notifications where id = ?", String::class.java, it)
                },
            )
            assertEquals(3, count("select count(*) from notifications where id like 'n-%' and params->>'title' = 'Two towels'"))
            // CI-08: the QR hand-over of the check-in named room 101; it lapses (read, push stopped) with the move.
            assertEquals(
                listOf(mapOf("read" to true, "push_status" to "CANCELLED", "room" to "101")),
                jdbc.queryForList(
                    "select read_at is not null as read, push_status, params->>'roomCode' as room from notifications " +
                        "where kind = 'GUEST_QR_READY' and params->>'reservationId' = ?",
                    reservation,
                ),
            )
            val taskRooms =
                jdbc
                    .queryForList("select id, room_id from requests where id like 'req-%'")
                    .associate { it["id"] to it["room_id"] }
            assertEquals(mapOf("req-waiting" to "r102", "req-held" to "r102", "req-done" to "r101", "req-repair" to "r101"), taskRooms)
            assertEquals(
                "clerk",
                jdbc.queryForObject("select owner_staff_id from requests where id = 'req-held'", String::class.java),
            )
            assertEquals(
                2,
                jdbc.queryForObject(
                    "select count(*) from request_activities where action = 'room_moved' and details->>'toRoomId' = 'r102'",
                    Int::class.java,
                ),
            )
            // The vacated room's housekeeping is the one new cleaning task.
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from requests where room_id = 'r101' and origin = 'checkout_finalized'",
                    Int::class.java,
                ),
            )
            assertEquals("r102", moved["rooms"][0]["roomId"].asText())
            assertEquals(reservation, moved["rooms"][0]["reservationId"].asText())
            assertEquals("IN_HOUSE", moved["rooms"][0]["status"].asText())
            assertEquals("r102", jdbc.queryForObject("select room_id from reservations where id = ?", String::class.java, reservation))
            assertEquals("DIRTY", roomStatus("r101"))
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals(1_000_000, call(get("$base/bookings/$id"), owner)["folio"]["total"].asLong())

            // 2026-09-26 12:00: an upgrade re-rates the night ahead only.
            clock.now = START.plus(Duration.ofDays(1)).plus(Duration.ofHours(2))
            relogin()
            val upgraded = call(post(path), clerk, mapOf("roomId" to "r105", "reason" to "Upgrade", "rerate" to true))
            assertEquals("type-deluxe", upgraded["rooms"][0]["roomTypeId"].asText())
            val priced = call(get("$base/bookings/$id"), owner)
            assertEquals(1_300_000, priced["roomsTotal"].asLong())
            assertEquals(1_300_000, priced["folio"]["total"].asLong())
            // The night slept in r102 stays with it; reports count only the night ahead for the deluxe type.
            assertEquals(
                """[{"date": "2026-09-25", "amount": 500000, "roomId": "r102", "roomTypeId": "type-hotel-a"}, """ +
                    """{"date": "2026-09-26", "amount": 800000}]""",
                jdbc.queryForObject("select priced_dates::text from reservations where id = ?", String::class.java, row),
            )
            val types =
                call(get("/api/reporting/accommodations/hotel-a/reports/by-room-type?from=2026-09-25&to=2026-09-26"), owner)["rows"]
            assertEquals(
                listOf(Triple("Deluxe", 1L, 800_000L), Triple("Standard", 1L, 500_000L)),
                types.map { Triple(it["roomType"].asText(), it["nights"].asLong(), it["revenue"].asLong()) },
            )
            assertEquals("DIRTY", roomStatus("r102"))
            assertEquals("OCCUPIED", roomStatus("r105"))
            val history =
                jdbc.queryForList(
                    "select detail::text from booking_history where booking_id = ? and action = 'room_moved'",
                    String::class.java,
                    id,
                )
            assertEquals(2, history.size)
            assertTrue(history.any { it!!.contains("\"reason\": \"Upgrade\"") && it.contains("\"rerated\": true") }, "$history")
            // B77: the tape chart ends r102's bar at the upgrade and starts r105's there, each with its own room type.
            val chart = call(get("$base/tape-chart?from=2026-09-25&to=2026-09-27"), owner)

            fun lane(room: String) =
                chart["rooms"].first { it["roomId"].asText() == room }["segments"].filter {
                    it["bookingId"].asText() ==
                        id
                }
            val left = lane("r102").single()
            assertEquals("CHECKED_OUT", left["roomStatus"].asText())
            assertEquals("type-hotel-a", left["roomTypeId"].asText())
            assertEquals("${clock.now}", left["checkOut"].asText())
            val current = lane("r105").single()
            assertEquals("IN_HOUSE", current["roomStatus"].asText())
            assertEquals("type-deluxe", current["roomTypeId"].asText())
            assertEquals("${clock.now}", current["checkIn"].asText())
            assertEquals(left["bookingRoomId"].asText(), current["bookingRoomId"].asText())

            // Past its check-out the stay checks out instead.
            clock.now = CHECK_OUT.plus(Duration.ofDays(1)).plus(Duration.ofHours(1))
            relogin()
            val ended = call(post(path), clerk, mapOf("roomId" to "r102", "reason" to "x"), 409)
            assertEquals("STAY_ENDED", ended["params"]["reason"].asText())
        }

        @Test fun `the tape chart names each room by its own guest, falls back to the booker and never relabels a purged one`() {
            val stayed = booking(rooms = listOf("r101"))
            val arriving = booking(rooms = listOf("r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(3)))
            checkIn(stayed, room(stayed), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val window = "$base/tape-chart?from=2026-09-25&to=2026-09-28"

            fun bar(
                token: String,
                roomId: String,
            ) = call(get(window), token)["rooms"].first { it["roomId"].asText() == roomId }["segments"].single()

            fun name(segment: JsonNode) = segment["guestName"].takeUnless { it.isNull }?.asText() to segment["guestNameSource"].asText()
            // C01: the in-house room reads its guest, not the booker; the room nobody is registered in yet reads the booker.
            for (token in listOf(owner, viewer)) {
                assertEquals("Le Van Tam" to "OCCUPANT", name(bar(token, "r101")))
                assertEquals("Nguyen Van hotel-a" to "BOOKER", name(bar(token, "r102")))
            }

            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            step(stayed, "initiate")
            step(stayed, "charges", emptyMap())
            pay(stayed, call(get("$base/bookings/$stayed/checkout"), owner)["folio"]["balance"].asLong())
            step(stayed, "key-returned")
            assertEquals("CHECKED_OUT", step(stayed, "finalize")["bookingStatus"].asText())
            // A departed stay keeps its bar and its name, read as checked out.
            val departed = bar(owner, "r101")
            assertEquals("CHECKED_OUT", departed["roomStatus"].asText())
            assertEquals("Le Van Tam" to "OCCUPANT", name(departed))

            // Past the retention window the guest's data is purged: the bar keeps its code and says so, never another name.
            clock.now = CHECK_OUT.plus(Duration.ofHours(25))
            relogin()
            assertTrue(purge.execute() > 0)
            val purged = bar(viewer, "r101")
            assertEquals(null to "ANONYMISED", name(purged))
            assertEquals(call(get("$base/bookings/$stayed"), owner)["code"].asText(), purged["code"].asText())
            // The open booking still holds its booker's profile.
            assertEquals("Nguyen Van hotel-a" to "BOOKER", name(bar(viewer, "r102")))
        }

        @Test fun `the unassigned rooms list every live row without a room, whatever the week, named like the chart bar`() {
            fun roomless(
                checkIn: Instant,
                guest: String = "guest-hotel-a",
                status: String = "CONFIRMED",
            ) = call(
                post("$base/bookings"),
                clerk,
                body(listOf(mapOf("roomTypeId" to "type-hotel-a")), checkIn, checkIn.plus(Duration.ofDays(1))) +
                    mapOf("bookerGuestId" to guest, "status" to status),
                201,
            )["id"].asText()

            fun listed(token: String = owner) = call(get("$base/unassigned-rooms"), token)

            assertEquals(0, listed()["total"].asInt())
            // A CHECKED_IN booking keeps its second room unassigned and PENDING: that room still waits for the desk.
            val mixed =
                call(
                    post("$base/bookings"),
                    clerk,
                    body(
                        listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101"), mapOf("roomTypeId" to "type-hotel-a")),
                        CHECK_IN,
                        CHECK_OUT,
                    ),
                    201,
                )["id"].asText()
            checkIn(mixed, row(mixed, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            val inHouseBooking = call(get("$base/bookings/$mixed"), owner)
            assertEquals("CHECKED_IN", inHouseBooking["status"].asText())
            val waitingRow = inHouseBooking["rooms"].single { it["roomId"].isNull }["id"].asText()

            GuestFixtures.insert(jdbc, "guest-purged", "hotel-a", "G-purged", "")
            val later = roomless(CHECK_IN.plus(Duration.ofDays(30)), status = "HOLD")
            val purged = roomless(CHECK_IN.plus(Duration.ofDays(60)), guest = "guest-purged")
            val soon = roomless(CHECK_IN.plus(Duration.ofDays(10)))
            // Assigned rows and cancelled bookings are not waiting for a room.
            booking(rooms = listOf("r102"), checkIn = CHECK_IN.plus(Duration.ofDays(20)), checkOut = CHECK_OUT.plus(Duration.ofDays(20)))
            val cancelled = roomless(CHECK_IN.plus(Duration.ofDays(5)))
            call(post("$base/bookings/$cancelled/cancel"), owner, mapOf("reason" to "x"), 200)

            val result = listed()
            assertEquals(4, result["total"].asInt())
            val items = result["items"]
            // Earliest check-in first, wherever it falls: this week, next month, two months out.
            assertEquals(listOf(mixed, soon, later, purged), items.map { it["bookingId"].asText() })
            // The row's own status, never its booking's: the booking is in house, the room without a number is not.
            assertEquals("CHECKED_IN", items[0]["status"].asText())
            assertEquals("PENDING", items[0]["roomStatus"].asText())
            assertEquals(waitingRow, items[0]["bookingRoomId"].asText())
            assertEquals("HOLD", items[2]["status"].asText())
            assertEquals("PENDING", items[2]["roomStatus"].asText())
            assertEquals("${CHECK_IN.plus(Duration.ofDays(10))}", items[1]["checkIn"].asText())
            assertEquals("type-hotel-a", items[1]["roomTypeId"].asText())
            // Named like a chart bar: the booker while nobody is registered, anonymised once the profile is purged.
            assertEquals("Nguyen Van hotel-a" to "BOOKER", items[0]["guestName"].asText() to items[0]["guestNameSource"].asText())
            assertTrue(items[3]["guestName"].isNull)
            assertEquals("ANONYMISED", items[3]["guestNameSource"].asText())
            // The week on screen changes nothing: the chart lists only the rows its window reaches.
            assertEquals(
                listOf(mixed),
                call(get("$base/tape-chart?from=2026-09-25&to=2026-09-28"), owner)["unassigned"].map { it["bookingId"].asText() },
            )

            // booking.booking.read is enough; another hotel's owner and a stranger are refused.
            assertEquals(4, listed(viewer)["total"].asInt())
            call(get("$base/unassigned-rooms"), otherOwner, expected = 404)
            call(get("$base/unassigned-rooms"), null, expected = 401)

            // Giving the row a room takes it off the list.
            val soonVersion = call(get("$base/bookings/$soon"), owner)["version"].asLong()
            edit(soon, soonVersion, mapOf("rooms" to listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r103"))))
            assertEquals(listOf(mixed, later, purged), listed()["items"].map { it["bookingId"].asText() })
        }

        @Test fun `a stay past its check-out stays listed until the no-show job closes it`() {
            val missed =
                call(
                    post("$base/bookings"),
                    clerk,
                    body(listOf(mapOf("roomTypeId" to "type-hotel-a")), CHECK_IN, CHECK_OUT),
                    201,
                )["id"].asText()
            clock.now = CHECK_OUT.plus(Duration.ofDays(2))
            relogin()
            assertEquals(listOf(missed), call(get("$base/unassigned-rooms"), owner)["items"].map { it["bookingId"].asText() })
            assertEquals(1, markNoShows.execute())
            relogin()
            assertEquals(0, call(get("$base/unassigned-rooms"), owner)["total"].asInt())
        }

        private data class DeclaredGroup(
            val code: String,
            val identities: List<String>,
            val token: String,
        )

        /** A submitted check-in group: representative Nguyen Thi Lan and adult Tran Van Minh. */
        @Test fun `a check-in made by mistake is reversed on its business date and the room is due in again`() {
            // OPERA Cloud Reverse Check In (CI-05). The default standard check-in is 14:00, so 10:00 is early and the
            // auto-applied surcharge is the only posting the check-in makes.
            surchargePolicy(autoApply = true)
            jdbc.update("delete from business_policies where key = 'stay.check_in_out'")
            staff("reverser", CLERK_PERMISSIONS + "booking.stay.reverse_check_in")
            val id = booking(rooms = listOf("r101"), checkIn = START.plus(Duration.ofHours(4)))
            val row = row(id, "r101")
            val reverse = "$base/bookings/$id/rooms/$row/check-in/reverse"
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            val guest = checkIn(id, row, people)["guestCredential"]["accessToken"].asText()
            val stay = call(get("$base/bookings/$id"), owner)["rooms"][0]["reservationId"].asText()
            assertEquals(1, count("select count(*) from folio_charges where type = 'SURCHARGE' and ref_type = 'EARLY_CHECK_IN'"))
            val case = call(post("/api/analytic/accommodations/hotel-a/guest-service-requests"), guest, expected = 201)
            val towels =
                mapOf(
                    "category" to "house-keeping",
                    "content" to "Towels",
                    "processId" to case["processId"].asText(),
                    "processVersion" to case["processVersion"].asInt(),
                    "caseId" to case["caseId"].asText(),
                )
            val request = call(post("/api/task/accommodations/hotel-a/tasks"), guest, towels, 201)["id"].asText()
            assertEquals(stay, jdbc.queryForObject("select reservation_id from requests where id = ?", String::class.java, request))
            assertTrue(call(get("$base/bookings/$id"), clerk)["rooms"][0]["checkInReversible"].asBoolean())

            // Strict input, and only a holder of the new permission.
            clock.now = START.plus(Duration.ofMinutes(10))
            relogin()
            val reverser = login("STAFF", "reverser@example.test", "hotel-a")
            assertEquals("roomStatus", call(post(reverse), reverser, emptyMap<String, Any>(), 400)["params"]["field"].asText())
            assertEquals("roomStatus", call(post(reverse), reverser, mapOf("roomStatus" to "OCCUPIED"), 400)["params"]["field"].asText())
            assertEquals("BOOKING_FORBIDDEN", call(post(reverse), clerk, mapOf("roomStatus" to "READY"), 403)["code"].asText())

            val reversed = call(post(reverse), reverser, mapOf("roomStatus" to "READY"))
            assertEquals("CONFIRMED", reversed["status"].asText())
            assertTrue(reversed["checkedInAt"].isNull)
            val due = reversed["rooms"][0]
            assertEquals(listOf("PENDING", "r101"), listOf(due["status"].asText(), due["roomId"].asText()))
            assertTrue(due["reservationId"].isNull)
            assertTrue(due["checkedInAt"].isNull)
            assertFalse(due["checkInReversible"].asBoolean())
            assertEquals("READY", roomStatus("r101"))
            // The stay is gone: its row waits again for the arrival, its guest token is dead, its request withdrawn,
            // its QR hand-over closed and the early check-in surcharge off the folio.
            assertEquals(
                mapOf("status" to "PENDING", "code" to null, "starts_at" to null, "occupancy_applied_at" to null),
                jdbc.queryForMap("select status, code, starts_at, occupancy_applied_at from reservations where id = ?", stay),
            )
            call(get("/api/booking/guest/checkout-request"), guest, expected = 401)
            assertEquals(
                "cancelled_by_reception",
                jdbc.queryForObject("select status from requests where id = ?", String::class.java, request),
            )
            // The same closer as a checkout, by the reversing clerk.
            assertEquals(
                listOf("check_in_reversed:reverser"),
                jdbc.queryForList(
                    "select details->>'reason' || ':' || actor_staff_id from request_activities where request_id = ? and action = 'withdraw'",
                    String::class.java,
                    request,
                ),
            )
            assertEquals(0, count("select count(*) from notifications where kind = 'GUEST_QR_READY' and read_at is null"))
            assertEquals(0, count("select count(*) from folio_charges where type = 'SURCHARGE'"))
            val detail =
                json.readTree(
                    jdbc.queryForObject(
                        "select detail::text from booking_history where booking_id = ? and action = 'room_check_in_reversed'",
                        String::class.java,
                        id,
                    ),
                )
            assertEquals(
                listOf(row, stay, "READY", "1"),
                listOf("bookingRoomId", "reservationId", "roomStatus", "tasksWithdrawn").map { detail[it].asText() },
            )
            assertTrue(detail["earlyCheckInSurcharge"].asLong() > 0)
            // A second reversal finds nothing in house.
            assertEquals("BOOKING_INVALID_STATE", call(post(reverse), reverser, mapOf("roomStatus" to "READY"), 409)["code"].asText())

            // The real arrival checks the same row in again: a new stay, a new QR; the token of the mistake stays dead.
            clock.now = START.plus(Duration.ofMinutes(20))
            relogin()
            val again = checkIn(id, row, people)
            val token = again["guestCredential"]["accessToken"].asText()
            assertEquals(stay, again["booking"]["rooms"][0]["reservationId"].asText())
            call(get("/api/booking/guest/checkout-request"), token, expected = 204)
            call(get("/api/booking/guest/checkout-request"), guest, expected = 401)
            assertEquals(2, count("select count(*) from notifications where kind = 'GUEST_QR_READY'"))
            // Used this time: the room goes to housekeeping.
            call(post(reverse), login("STAFF", "reverser@example.test", "hotel-a"), mapOf("roomStatus" to "DIRTY"))
            assertEquals("DIRTY", roomStatus("r101"))
            assertEquals(0, count("select count(*) from folio_charges where type = 'SURCHARGE'"))
            assertEquals(2, actions(id).count { it == "room_check_in_reversed" })
        }

        @Test fun `a check-in is not reversed once money moved, an invoice was issued, the day closed or checkout began`() {
            staff("reverser", CLERK_PERMISSIONS + "booking.stay.reverse_check_in")
            val id = booking(rooms = listOf("r102"))
            val row = row(id, "r102")
            val reverse = "$base/bookings/$id/rooms/$row/check-in/reverse"
            checkIn(id, row, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            var reverser = login("STAFF", "reverser@example.test", "hotel-a")

            fun refused(): JsonNode {
                val body = call(post(reverse), reverser, mapOf("roomStatus" to "READY"), 409)
                assertEquals("BOOKING_INVALID_STATE", body["code"].asText())
                assertEquals(row, body["params"]["bookingRoomId"].asText())
                return body["params"]
            }
            // A payment since the check-in, even a deposit, stops it; a draft e-invoice does not.
            pay(id, 100_000)
            val posted = refused()
            assertEquals(listOf("FOLIO_POSTED", "0", "1"), listOf("reason", "postedCharges", "payments").map { posted[it].asText() })
            jdbc.update(
                "insert into einvoices(id,accommodation_id,code,booking_id,issue_mode,status,buyer_name,serial,base_amount,vat_percent," +
                    "vat_amount,total,invoice_no,issued_at,created_at,updated_at) values ('inv-1','hotel-a','INV-1',?,'MANUAL_DRAFT'," +
                    "'DRAFT','Tran Van Minh','C26TAA',100000,8,8000,108000,'0000001',now(),now(),now())",
                id,
            )
            assertEquals("FOLIO_POSTED", refused()["reason"].asText())
            assertEquals(1, jdbc.update("update einvoices set status = 'ISSUED' where booking_id = ?", id))
            assertEquals("EINVOICE_ISSUED", refused()["reason"].asText())
            // At 06:00 local the business date of the check-in closes.
            clock.now = Instant.parse("2026-09-25T23:00:00Z")
            relogin()
            reverser = login("STAFF", "reverser@example.test", "hotel-a")
            assertFalse(call(get("$base/bookings/$id"), clerk)["rooms"][0]["checkInReversible"].asBoolean())
            assertEquals("REVERSE_CLOSED", refused()["reason"].asText())
            step(id, "initiate")
            assertEquals("CHECKOUT_STARTED", refused()["reason"].asText())
            // Nothing changed.
            assertEquals("IN_HOUSE", call(get("$base/bookings/$id"), owner)["rooms"][0]["status"].asText())
            assertEquals("OCCUPIED", roomStatus("r102"))
            assertEquals(1, count("select count(*) from reservations where code is not null"))
            assertEquals(0, actions(id).count { it == "room_check_in_reversed" })
        }

        @Test fun `check-in draws a declared, a corrected and a typed room as one case each from the desk's first look (BPMN-04)`() {
            room("r105", "hotel-a", "105", "READY")
            staff("desk", CLERK_PERMISSIONS + "guest.checkin_group.read")
            val desk = login("STAFF", "desk@example.test", "hotel-a")
            val id = booking(rooms = listOf("r101", "r102", "r105"))
            val declared = group()
            val corrected = group(person("Pham Thi Hoa", "012345678911"))
            val groups = "/api/guest/accommodations/hotel-a/checkin-groups"
            val looked = START.plusSeconds(300)
            clock.now = looked
            call(get("$groups/${declared.code}"), desk)
            clock.now = START.plusSeconds(360)
            call(get("$groups/${corrected.code}"), desk)
            val fixed = START.plusSeconds(480)
            clock.now = fixed
            call(
                put("/api/guest/accommodations/hotel-a/identities/${corrected.identities[0]}/declaration"),
                desk,
                person("Pham Thi Hoa", "012345678912") - "ageGroup",
            )
            val committed = START.plusSeconds(600)
            clock.now = committed
            // A later look keeps the desk's first one.
            call(get("$groups/${declared.code}"), desk)

            fun seat(
                roomId: String,
                body: Map<String, Any?>,
            ) = call(post("$base/bookings/$id/rooms/${row(id, roomId)}/check-in"), desk, body)
            seat("r101", mapOf("people" to declared.identities.map { mapOf("identityId" to it) }, "checkinGroupCode" to declared.code))
            seat("r105", mapOf("people" to listOf(mapOf("identityId" to corrected.identities[0])), "checkinGroupCode" to corrected.code))
            seat("r102", mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            assertEquals(
                listOf(mapOf("code" to declared.code, "desk_opened_at" to Timestamp.from(looked), "corrected_at" to null)),
                jdbc.queryForList(
                    "select code, desk_opened_at, corrected_at from guest_checkin_groups where code = ?",
                    declared.code,
                ),
            )
            assertEquals(
                Timestamp.from(fixed),
                jdbc.queryForObject("select corrected_at from guest_checkin_groups where code = ?", Timestamp::class.java, corrected.code),
            )
            assertEquals(3, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))

            fun case(roomId: String) =
                jdbc
                    .queryForList(
                        "select lifecycle || ':' || element_id as step, occurred_at from diflow_outbox where case_id = (select distinct " +
                            "case_id from diflow_outbox where process_id = 'Process_CheckIn' and attributes->>'booking_room_id' = ?) " +
                            "order by sequence",
                        row(id, roomId),
                    ).associate { it["step"] as String to (it["occurred_at"] as Timestamp).toInstant() }
            // The declared room starts at the desk's first look and matches until the commit.
            val pwa = case("r101")
            assertEquals(looked, pwa["COMPLETE:StartEvent_GuestArrives"])
            assertEquals(looked, pwa["COMPLETE:Task_GuestDeclareInfo"])
            assertEquals(committed, pwa["COMPLETE:Task_MatchGuestInfo"])
            assertFalse(pwa.keys.any { it.endsWith("Task_EditGuestInfo") || it.endsWith("Task_ReceptionistInputInfo") })
            // The corrected room leaves matching for editing at the first correction.
            val edited = case("r105")
            assertEquals(START.plusSeconds(360), edited["COMPLETE:StartEvent_GuestArrives"])
            assertEquals(fixed, edited["COMPLETE:Task_MatchGuestInfo"])
            assertEquals(fixed, edited["START:Task_EditGuestInfo"])
            assertEquals(committed, edited["COMPLETE:Task_EditGuestInfo"])
            // The room typed at the desk is drawn at the commit.
            val typed = case("r102")
            assertTrue("START:Task_ReceptionistInputInfo" in typed && typed.keys.none { it.endsWith("Task_GuestDeclareInfo") })
            assertEquals(setOf(committed), typed.values.toSet())
            for (path in listOf(pwa, edited, typed)) assertEquals(committed, path["COMPLETE:EndEvent_GuestGrantedAccess"])
        }

        @Test fun `a check-in naming the case the screen walked takes it to the access QR and leaves another booking's case alone`() {
            room("r105", "hotel-a", "105", "READY")
            room("r106", "hotel-a", "106", "READY")
            val id = booking(rooms = listOf("r101", "r102"))
            val other = booking(rooms = listOf("r105", "r106"))
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            val walked = openCase(analytic, "BOOKING", id)
            assertEquals(
                2,
                jdbc.queryForObject("select process_version from diflow_outbox where case_id = ? limit 1", Int::class.java, walked),
            )
            walkToApproval(analytic, walked)
            val first = row(id, "r101")
            val people = mapOf("people" to listOf(person("Le Van Tam", "012345678909")))
            // A case id too long for the id column is a bad request and nothing is checked in.
            tick()
            call(post("$base/bookings/$id/rooms/$first/check-in"), clerk, people + ("processCaseId" to "x".repeat(65)), 400)
            assertTrue(call(get("$base/bookings/$id"), clerk)["rooms"].all { it["reservationId"].isNull })
            // Another booking's case and an unknown case never fail a check-in: the stay is made, the process log writes nothing.
            val foreign = openCase(analytic, "BOOKING", other)
            val before = processSteps(walked)
            tick()
            checkIn(other, row(other, "r105"), mapOf("people" to listOf(person("Pham Van Hai", "012345678913")), "processCaseId" to walked))
            checkIn(
                other,
                row(other, "r106"),
                mapOf("people" to listOf(person("Do Van Binh", "012345678914")), "processCaseId" to "missing"),
            )
            assertTrue(call(get("$base/bookings/$other"), clerk)["rooms"].all { !it["reservationId"].isNull })
            assertEquals(before, processSteps(walked))
            assertEquals(1, count("select count(*) from diflow_outbox where case_id = '$foreign'"))
            assertEquals(0, count("select count(*) from diflow_outbox where case_id = 'missing'"))
            tick()
            checkIn(id, first, people + ("processCaseId" to walked))
            val steps = processSteps(walked)
            assertEquals(
                listOf(
                    "COMPLETE:Task_ApproveCheckIn",
                    "START:Task_ActivateInHouseAndCreateAccess",
                    "COMPLETE:Task_ActivateInHouseAndCreateAccess",
                    "START:Task_IssueAccessQR",
                ),
                steps.filterNot { it.startsWith("SCHEDULE:") }.takeLast(4),
            )
            // The arrival goes on in the same case: the screen sends the token back for the second room, whose commit takes it again.
            tick()
            caseStep(analytic, walked, "Task_IssueAccessQR", "COMPLETE", "Task_CheckRoomAndSelect")
            for (element in listOf("Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")) {
                tick()
                caseStep(analytic, walked, element, "START")
                caseStep(analytic, walked, element, "COMPLETE")
            }
            tick()
            caseStep(analytic, walked, "Task_ApproveCheckIn", "START")
            tick()
            checkIn(id, row(id, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902")), "processCaseId" to walked))
            assertEquals(
                setOf(first, row(id, "r102")),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_room_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        walked,
                    ).toSet(),
            )
            assertEquals(2, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))
        }

        @Test fun `the first commit binds the case opened for the arrival to its people, and a commit about others leaves it alone`() {
            room("r105", "hotel-a", "105", "READY")
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            // An arrival is about the accommodation that opens it.
            call(post(analytic), clerk, mapOf("processId" to "Process_CheckIn", "subject" to subject("ARRIVAL", "hotel-b")), 400)
            val booked = booking(rooms = listOf("r105"))
            val bookingCase = openCase(analytic, "BOOKING", booked)
            val arrival = openCase(analytic, "ARRIVAL", "hotel-a")
            walkToApproval(analytic, arrival)
            val received = group()

            fun walkIn(
                caseId: String?,
                who: String = clerk,
                expected: Int,
                using: Pair<String, Int> = "r101" to 0,
            ) = call(
                post("$base/bookings/walk-in/check-in"),
                who,
                mapOf(
                    "bookerGuestId" to "guest-hotel-a",
                    "checkOut" to "$CHECK_OUT",
                    "checkinGroupCode" to received.code,
                    "applyEarlySurcharge" to true,
                    "rooms" to
                        listOf(
                            mapOf("roomId" to using.first, "people" to listOf(mapOf("identityId" to received.identities[using.second]))),
                        ),
                ) + (if (caseId == null) emptyMap() else mapOf("processCaseId" to caseId)),
                expected,
            )
            tick()
            // A case of another booking never fails the walk-in: the stay is made and that case's process log stays as it was.
            val foreign = processSteps(bookingCase)
            val unchanged = processSteps(arrival)
            walkIn(bookingCase, using = "r102" to 1, expected = 201)
            assertEquals(foreign, processSteps(bookingCase))
            assertEquals(unchanged, processSteps(arrival))
            val result = walkIn(arrival, expected = 201)
            val id = result["id"].asText()
            assertEquals(
                listOf(
                    "COMPLETE:Task_ApproveCheckIn",
                    "START:Task_ActivateInHouseAndCreateAccess",
                    "COMPLETE:Task_ActivateInHouseAndCreateAccess",
                    "START:Task_IssueAccessQR",
                ),
                (processSteps(arrival) - unchanged.toSet()).filterNot { it.startsWith("SCHEDULE:") },
            )
            assertEquals(
                setOf(id),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        arrival,
                    ).toSet(),
            )
            // The walk-in's people came from the declaration, so the arrival follows it: a room of another booking, typed at the desk,
            // still checks in and the arrival is left as it was.
            tick()
            val followed = processSteps(arrival)
            checkIn(
                booked,
                row(booked, "r105"),
                mapOf("people" to listOf(person("Le Van Tam", "012345678909")), "processCaseId" to arrival),
            )
            assertEquals(followed, processSteps(arrival))
            assertEquals(3, count("select count(*) from bookings"))
            assertEquals(
                setOf(received.code),
                jdbc
                    .queryForList(
                        "select distinct c.code from diflow_outbox o, jsonb_array_elements_text(o.attributes->'checkin_group_ids') g, " +
                            "guest_checkin_groups c where o.case_id = ? and c.id = g",
                        String::class.java,
                        arrival,
                    ).toSet(),
            )
        }

        @Test fun `a check-in while the desk's guest entry still runs completes that step and the approval the commit proves`() {
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            val id = booking(rooms = listOf("r101"))
            val walked = openCase(analytic, "BOOKING", id)
            for ((element, next) in listOf(
                "Task_ClassifyGuestFlow" to "Task_CheckRoomAndSelect",
                "Task_CheckRoomAndSelect" to "Task_InputAndAssignGuests",
            )) {
                tick()
                caseStep(analytic, walked, element, "START")
                caseStep(analytic, walked, element, "COMPLETE", next)
            }
            // The screen started typing the guests in and never reported the end or the approval; the commit is the proof.
            tick()
            caseStep(analytic, walked, "Task_InputAndAssignGuests", "START")
            tick()
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909")), "processCaseId" to walked))
            assertEquals(
                listOf(
                    "COMPLETE:Task_InputAndAssignGuests",
                    "SCHEDULE:Task_ApproveCheckIn",
                    "START:Task_ApproveCheckIn",
                    "COMPLETE:Task_ApproveCheckIn",
                    "START:Task_ActivateInHouseAndCreateAccess",
                    "COMPLETE:Task_ActivateInHouseAndCreateAccess",
                    "SCHEDULE:Task_IssueAccessQR",
                    "START:Task_IssueAccessQR",
                ),
                processSteps(walked).filter { ":Task_" in it }.takeLast(8),
            )
            // A late report of the step the commit passed finds it done.
            call(
                post("$analytic/$walked/steps"),
                clerk,
                mapOf(
                    "processId" to "Process_CheckIn",
                    "elementId" to "Task_InputAndAssignGuests",
                    "lifecycle" to "COMPLETE",
                    "clientSeq" to caseSeq++,
                ),
                409,
            )
            assertEquals(1, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))
        }

        @Test fun `a room check-in with typed people binds the arrival to its booking, and another booking's check-in leaves it alone`() {
            room("r105", "hotel-a", "105", "READY")
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            val id = booking(rooms = listOf("r101", "r102"))
            val other = booking(rooms = listOf("r105"))
            val arrival = openCase(analytic, "ARRIVAL", "hotel-a")
            walkToApproval(analytic, arrival)
            tick()
            checkIn(id, row(id, "r101"), mapOf("people" to listOf(person("Le Van Tam", "012345678909")), "processCaseId" to arrival))
            assertEquals(
                setOf(id),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        arrival,
                    ).toSet(),
            )
            tick()
            caseStep(analytic, arrival, "Task_IssueAccessQR", "COMPLETE", "Task_CheckRoomAndSelect")
            for (element in listOf("Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")) {
                tick()
                caseStep(analytic, arrival, element, "START")
                caseStep(analytic, arrival, element, "COMPLETE")
            }
            tick()
            caseStep(analytic, arrival, "Task_ApproveCheckIn", "START")
            tick()
            // The arrival follows the booking it was bound to: another booking's room still checks in, the arrival is untouched.
            val stranger = mapOf("people" to listOf(person("Pham Van Hai", "012345678903")), "processCaseId" to arrival)
            val before = processSteps(arrival)
            checkIn(other, row(other, "r105"), stranger)
            assertTrue(call(get("$base/bookings/$other"), clerk)["rooms"].all { !it["reservationId"].isNull })
            assertEquals(before, processSteps(arrival))
            tick()
            checkIn(id, row(id, "r102"), mapOf("people" to listOf(person("Tran Van Minh", "012345678902")), "processCaseId" to arrival))
            assertEquals(1, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))
        }

        @Test fun `a walk-in of several rooms is one pass of its case, bound to its booking and every room of it`() {
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            val arrival = openCase(analytic, "ARRIVAL", "hotel-a")
            walkToApproval(analytic, arrival)
            val received = group()
            tick()
            val result =
                call(
                    post("$base/bookings/walk-in/check-in"),
                    clerk,
                    mapOf(
                        "bookerGuestId" to "guest-hotel-a",
                        "checkOut" to "$CHECK_OUT",
                        "checkinGroupCode" to received.code,
                        "applyEarlySurcharge" to true,
                        "processCaseId" to arrival,
                        "rooms" to
                            listOf("r101", "r102").mapIndexed { index, roomId ->
                                mapOf("roomId" to roomId, "people" to listOf(mapOf("identityId" to received.identities[index])))
                            },
                    ),
                    201,
                )
            val id = result["id"].asText()
            val committed = processSteps(arrival).takeLast(5)
            assertEquals(
                listOf(
                    "COMPLETE:Task_ApproveCheckIn",
                    "START:Task_ActivateInHouseAndCreateAccess",
                    "COMPLETE:Task_ActivateInHouseAndCreateAccess",
                    "SCHEDULE:Task_IssueAccessQR",
                    "START:Task_IssueAccessQR",
                ),
                committed,
            )
            assertEquals(1, processSteps(arrival).count { it == "COMPLETE:Task_ApproveCheckIn" })
            assertEquals(
                setOf(id),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        arrival,
                    ).toSet(),
            )
            assertEquals(
                setOf(row(id, "r101"), row(id, "r102")),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_room_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        arrival,
                    ).toSet(),
            )
            assertEquals(1, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))
        }

        @Test fun `a case opened for a declaration code takes the rooms of that declaration's guests, of one booking or of several`() {
            val analytic = "/api/analytic/accommodations/hotel-a/process-cases"
            val first = booking(rooms = listOf("r101"))
            val second = booking(rooms = listOf("r102"))
            val received = group()
            val groupId = jdbc.queryForObject("select id from guest_checkin_groups where code = ?", String::class.java, received.code)!!
            val walked = openCase(analytic, "CHECKIN_GROUP", groupId)
            walkToApproval(analytic, walked)
            val fromCode = { index: Int, caseId: String ->
                mapOf(
                    "checkinGroupCode" to received.code,
                    "people" to listOf(mapOf("identityId" to received.identities[index])),
                    "processCaseId" to caseId,
                )
            }
            tick()
            // A room whose guests were typed at the desk has none of the declaration's people: the room is checked in,
            // the case takes none of it (the process log never fails a check-in) and still waits at the approval.
            jdbc.update("update rooms set room_status_id = 'READY-hotel-a' where id = 'r103'")
            val stranger = booking(rooms = listOf("r103"))
            val typed = mapOf("people" to listOf(person("Le Van Tam", "012345678909")), "processCaseId" to walked)
            assertEquals("CHECKED_IN", checkIn(stranger, row(stranger, "r103"), typed)["booking"]["status"].asText())
            assertEquals(0, processSteps(walked).count { it == "COMPLETE:Task_ApproveCheckIn" })
            checkIn(first, row(first, "r101"), fromCode(0, walked))
            // The second guest of the code is seated in another booking and runs on the same case.
            tick()
            caseStep(analytic, walked, "Task_IssueAccessQR", "COMPLETE", "Task_CheckRoomAndSelect")
            for (element in listOf("Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")) {
                tick()
                caseStep(analytic, walked, element, "START")
                caseStep(analytic, walked, element, "COMPLETE")
            }
            tick()
            caseStep(analytic, walked, "Task_ApproveCheckIn", "START")
            tick()
            checkIn(second, row(second, "r102"), fromCode(1, walked))
            assertEquals(
                setOf(first, second),
                jdbc
                    .queryForList(
                        "select distinct jsonb_array_elements_text(attributes->'booking_ids') from diflow_outbox where case_id = ?",
                        String::class.java,
                        walked,
                    ).toSet(),
            )
            assertEquals(1, count("select count(distinct case_id) from diflow_outbox where process_id = 'Process_CheckIn'"))
        }

        @Test fun `legacy checkout follows each room's case from the guest's request or the desk to payment and finalize (BPMN-04)`() {
            val id = booking(rooms = listOf("r101", "r102"))
            val first = row(id, "r101")
            val second = row(id, "r102")
            val guest =
                checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))["guestCredential"]["accessToken"]
                    .asText()
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            clock.now = CHECK_OUT.minus(Duration.ofHours(1))
            relogin()
            // Rehydrate the previous guest request path; canonical new requests deliberately remain per-stay.
            val scope =
                com.diid.stayflow.booking.application.service.BookingScope(
                    com.diid.stayflow.booking.domain.model
                        .BookingAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), true),
                    com.diid.stayflow.booking.domain.model
                        .BookingActorRef("GUEST", first),
                    clock.now,
                )
            assertNotNull(legacyCheckout.requestRoom(scope, bookingRepository.findStayRoom("hotel-a", first)!!))
            assertEquals(listOf(first), openCheckoutRooms())
            tick()
            step(id, "initiate")
            assertEquals(listOf(first, second), openCheckoutRooms())
            val cases = listOf(first, second).map { checkoutCases(it).single() }
            // Starting the checkout opens the cases and creates no inspection: each waits at the merge for reception's choice.
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            tick()
            step(id, "inspection-requested")
            // Each room's inspection reports into its own case.
            assertEquals(
                cases.toSet(),
                jdbc.queryForList("select case_id from requests where origin = 'checkout_inspection'", String::class.java).toSet(),
            )
            tick()
            // Reception then goes on without the inspection: each open one is withdrawn, then the charges follow.
            step(id, "inspection-skipped")
            tick()
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            tick()
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            tick()
            step(id, "key-returned")
            tick()
            val recorded = count("select count(*) from diflow_outbox where process_id = 'Process_Checkout'")
            // A finalize that rolls back records nothing.
            jdbc.execute(
                """
                create function reject_guest_queue() returns trigger language plpgsql as 'begin
                  if NEW.purge_after is not null then raise exception ''Injected queue failure''; end if;
                  return NEW;
                end';
                create trigger reject_guest_queue before update on guest_common for each row execute function reject_guest_queue();
                """.trimIndent(),
            )
            try {
                step(id, "finalize", expected = 503)
            } finally {
                jdbc.execute("drop trigger reject_guest_queue on guest_common; drop function reject_guest_queue()")
            }
            assertEquals(recorded, count("select count(*) from diflow_outbox where process_id = 'Process_Checkout'"))
            assertEquals(listOf(first, second), openCheckoutRooms())
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())

            val (requested, initiated) = cases.map { processSteps(it) }
            assertTrue("START:Task_GuestRequestPWA" in requested && "START:Task_ReceptionInitiate" !in requested, "$requested")
            assertTrue("START:Task_ReceptionInitiate" in initiated && "START:Task_GuestRequestPWA" !in initiated, "$initiated")
            for (path in listOf(requested, initiated)) {
                // The gateway is drawn once, when reception chose; skipping the sent inspection leaves its lane through
                // reception's own decision (Flow_33), a flow the model has, so nothing is withdrawn.
                assertEquals(1, path.count { it == "COMPLETE:Gateway_InspectionRequired" }, "$path")
                assertEquals(1, path.count { it == "COMPLETE:Task_ReceptionAssign" }, "$path")
                assertEquals(1, path.count { it == "COMPLETE:Gateway_ReceptionDecision" }, "$path")
                assertTrue(path.none { it.startsWith("WITHDRAW:") }, "$path")
                assertTrue(path.none { it.endsWith("Task_CheckRoom") }, "$path")
                assertEquals(1, path.count { it == "START:Task_CollectPayment" }, "$path")
                assertEquals("COMPLETE:End_Checkout", path.last())
            }
            assertEquals(emptyList<String>(), openCheckoutRooms())
            // Q7: booking-level steps carry the booking and its room count on every room's case.
            assertEquals(
                listOf(mapOf("booking" to id, "rooms" to "2", "cases" to 2L)),
                jdbc.queryForList(
                    "select attributes->>'booking_id' booking, attributes->>'booking_rooms' rooms, count(distinct case_id) cases " +
                        "from diflow_outbox where element_id = 'Task_FinalizeCheckout' and lifecycle = 'COMPLETE' group by 1, 2",
                ),
            )
        }

        @Test fun `a room leaving alone ends its own case, a cancel and the property PMS abort the open one (BPMN-04)`() {
            val id = booking(rooms = listOf("r101", "r102"), checkOut = CHECK_OUT.plus(Duration.ofDays(1)))
            val first = row(id, "r101")
            val second = row(id, "r102")
            checkIn(id, first, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            checkIn(id, second, mapOf("people" to listOf(person("Tran Van Minh", "012345678902"))))
            clock.now = CHECK_OUT
            relogin()
            val alone = "$base/bookings/$id/rooms/$second/check-out"
            call(post(alone), clerk, mapOf("confirmEarlyDeparture" to true))
            val lone = processSteps(checkoutCases(second).single())
            assertTrue("START:Task_ReceptionCheckOutRoom" in lone, "$lone")
            // Leaving alone is the desk's choice not to inspect: the gateway is drawn once, nothing is sent or withdrawn.
            assertEquals(1, lone.count { it == "COMPLETE:Gateway_InspectionRequired" }, "$lone")
            assertTrue(lone.none { it.startsWith("WITHDRAW:") }, "$lone")
            assertEquals(0, count("select count(*) from requests where origin = 'checkout_inspection'"))
            assertTrue(lone.none { it.endsWith("Task_PrintInvoiceConfirm") }, "$lone")
            assertEquals("COMPLETE:End_Checkout", lone.last())

            tick()
            step(id, "initiate")
            tick()
            step(id, "cancel")
            tick()
            step(id, "initiate")
            tick()
            pmsCheckout.execute(FinalizePmsCheckoutCommand("hotel-a", "r101"))
            val (cancelled, pms) = checkoutCases(first).map { processSteps(it) }
            assertTrue(cancelled.last().startsWith("PI_ABORT:"), "$cancelled")
            assertTrue(pms.last().startsWith("PI_ABORT:"), "$pms")
            assertEquals(
                listOf("checkout_cancelled", "pms_checkout"),
                jdbc.queryForList(
                    "select attributes->>'reason' from diflow_outbox where lifecycle = 'PI_ABORT' order by occurred_at",
                    String::class.java,
                ),
            )
            assertEquals(emptyList<String>(), openCheckoutRooms())
            // The PMS opens no case of its own.
            assertEquals(3, count("select count(*) from process_case_subjects"))
        }

        @Test fun `a checkout restarted after its inspection was done follows the done inspection and ends at the end (BPMN-04)`() {
            restartCheckoutAfterDoneInspection()
        }

        @Test fun `a checkout restarted after its inspection was done ends at the end on version 1 of the process too (BPMN-04)`() {
            setActiveCheckoutVersion(1)
            try {
                restartCheckoutAfterDoneInspection()
            } finally {
                setActiveCheckoutVersion(2)
            }
        }

        private fun setActiveCheckoutVersion(version: Int) {
            jdbc.update("update bpmn_processes set is_active = false where id = 'Process_Checkout'")
            jdbc.update("update bpmn_processes set is_active = true where id = 'Process_Checkout' and version = ?", version)
        }

        private fun restartCheckoutAfterDoneInspection() {
            val id = booking(rooms = listOf("r101"))
            val room = row(id, "r101")
            checkIn(id, room, mapOf("people" to listOf(person("Le Van Tam", "012345678909"))))
            clock.now = CHECK_OUT
            relogin()
            tick()
            step(id, "initiate")
            tick()
            step(id, "inspection-requested")
            // Housekeeping finishes the inspection, then the desk cancels the checkout and starts it again.
            jdbc.update(
                "update requests set status = 'completed', owner_staff_id = 'clerk', updated_at = ? where origin = 'checkout_inspection'",
                Timestamp.from(clock.now),
            )
            tick()
            step(id, "cancel")
            tick()
            step(id, "initiate")
            tick()
            step(id, "inspection-requested")
            tick()
            step(id, "charges", mapOf("lines" to emptyList<Any>()))
            tick()
            pay(id, call(get("$base/bookings/$id/checkout"), owner)["folio"]["balance"].asLong())
            tick()
            step(id, "key-returned")
            tick()
            assertEquals("CHECKED_OUT", step(id, "finalize")["bookingStatus"].asText())

            val (cancelled, restarted) = checkoutCases(room).map { processSteps(it) }
            assertTrue(cancelled.last().startsWith("PI_ABORT:"), "$cancelled")
            // The reused inspection is drawn as done, so the charges, the key and the finalize all find the case in place.
            assertTrue("COMPLETE:Task_CheckRoom" in restarted, "$restarted")
            assertTrue(restarted.none { it.startsWith("PI_ABORT:") }, "$restarted")
            assertEquals("COMPLETE:End_Checkout", restarted.last())
            assertEquals(emptyList<String>(), openCheckoutRooms())
        }

        private fun tick() {
            clock.now = clock.now.plusSeconds(60)
        }

        /** BPMN-04: the booking rooms with an open checkout case. */
        private fun openCheckoutRooms() =
            jdbc
                .queryForList(
                    "select subject_id from process_case_subjects where process_id = 'Process_Checkout' and closed_at is null " +
                        "order by opened_at, subject_id",
                    String::class.java,
                ).map { it!! }

        private fun checkoutCases(bookingRoomId: String) =
            jdbc
                .queryForList(
                    "select case_id from process_case_subjects where process_id = 'Process_Checkout' and subject_id = ? order by opened_at",
                    String::class.java,
                    bookingRoomId,
                ).map { it!! }

        private var caseSeq = 0L

        private fun subject(
            type: String,
            id: String,
        ) = mapOf("type" to type, "id" to id)

        private fun openCase(
            analytic: String,
            type: String,
            id: String,
        ) = call(post(analytic), clerk, mapOf("processId" to "Process_CheckIn", "subject" to subject(type, id)), 201)["caseId"].asText()

        private fun caseStep(
            analytic: String,
            caseId: String,
            element: String,
            lifecycle: String,
            next: String? = null,
        ) = call(
            post("$analytic/$caseId/steps"),
            clerk,
            mapOf("processId" to "Process_CheckIn", "elementId" to element, "lifecycle" to lifecycle, "clientSeq" to caseSeq++) +
                (if (next == null) emptyMap() else mapOf("next" to next)),
        )

        /** The receptionist's screen takes a desk-typed check-in case to the start of the approval. */
        private fun walkToApproval(
            analytic: String,
            caseId: String,
        ) {
            fun work(
                element: String,
                next: String? = null,
            ) {
                tick()
                caseStep(analytic, caseId, element, "START")
                caseStep(analytic, caseId, element, "COMPLETE", next)
            }
            work("Task_ClassifyGuestFlow", "Task_CheckRoomAndSelect")
            work("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
            work("Task_InputAndAssignGuests")
            tick()
            caseStep(analytic, caseId, "Task_ApproveCheckIn", "START")
        }

        private fun processSteps(caseId: String) =
            jdbc
                .queryForList(
                    "select lifecycle || ':' || element_id from diflow_outbox where case_id = ? order by sequence",
                    String::class.java,
                    caseId,
                ).map { it!! }

        private fun group(
            representative: Map<String, Any?> = person("Nguyen Thi Lan", "012345678901"),
            mode: String? = null,
        ): DeclaredGroup {
            val public = "/api/guest/public/accommodations/hotel-a/checkin-groups"
            val created =
                call(
                    post(public).header("X-Real-IP", "group-${UUID.randomUUID()}"),
                    null,
                    mapOf(
                        "checkInDate" to "2026-09-25",
                        "checkOutDate" to "2026-09-27",
                        "purpose" to "leisure",
                        "roomPreference" to "deluxe",
                        "otaSource" to "not_online",
                        "representative" to representative - "ageGroup",
                        "members" to listOf(person("Tran Van Minh", "012345678902") - "ageGroup"),
                    ) + listOfNotNull(mode?.let { "paymentMode" to it }).toMap(),
                    201,
                )
            val token = created["groupToken"].asText()
            val people = call(get("$public/me").header("X-Group-Token", token), null)["people"]
            val ordered = people.sortedBy { if (it["person"]["fullName"].asText() == representative["fullName"]) 0 else 1 }
            return DeclaredGroup(created["code"].asText(), ordered.map { it["id"].asText() }, token)
        }

        private fun person(
            fullName: String,
            documentNumber: String?,
            dateOfBirth: String = "1990-01-02",
            ageGroup: String = "ADULT",
        ): Map<String, Any?> =
            mapOf(
                "fullName" to fullName,
                "dateOfBirth" to dateOfBirth,
                "documentNumber" to documentNumber,
                "nationality" to "VN",
                "gender" to "female",
                "address" to "12 Tran Phu, Da Nang",
                "ageGroup" to ageGroup,
            )

        private fun booking(
            rooms: List<String>,
            checkIn: Instant = CHECK_IN,
            checkOut: Instant = CHECK_OUT,
            status: String = "CONFIRMED",
        ): String =
            call(
                post("$base/bookings"),
                clerk,
                body(rooms.map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }, checkIn, checkOut) + ("status" to status),
                201,
            )["id"].asText()

        private fun body(
            rooms: List<Map<String, String>>,
            checkIn: Instant,
            checkOut: Instant,
        ): Map<String, Any?> =
            mapOf(
                "bookerGuestId" to "guest-hotel-a",
                "checkIn" to "$checkIn",
                "checkOut" to "$checkOut",
                "rooms" to rooms,
                "status" to "CONFIRMED",
            )

        private fun room(bookingId: String) = call(get("$base/bookings/$bookingId"), owner)["rooms"][0]["id"].asText()

        private fun row(
            bookingId: String,
            roomId: String,
        ) = call(get("$base/bookings/$bookingId"), owner)["rooms"].first { it["roomId"].asText() == roomId }["id"].asText()

        private fun checkIn(
            bookingId: String,
            bookingRoomId: String,
            body: Map<String, Any?>,
            expected: Int = 200,
        ) = call(post("$base/bookings/$bookingId/rooms/$bookingRoomId/check-in"), clerk, body, expected)

        private fun edit(
            bookingId: String,
            version: Long,
            changes: Map<String, Any?>,
            expected: Int = 200,
        ) = call(patch("$base/bookings/$bookingId"), clerk, changes + ("version" to version), expected)

        private fun step(
            bookingId: String,
            step: String,
            body: Map<String, Any?>? = null,
            expected: Int = 200,
            actor: String = clerk,
        ) = call(post("$base/bookings/$bookingId/checkout/$step"), actor, body, expected)

        private fun pay(
            bookingId: String,
            amount: Long,
        ) {
            call(
                post(
                    "/api/billing/accommodations/hotel-a/bookings/$bookingId/payments",
                ).header("Idempotency-Key", "pay-$bookingId-$amount"),
                owner,
                mapOf("amount" to amount, "method" to "CARD"),
                201,
            )
        }

        private fun surchargePolicy(autoApply: Boolean) =
            policy(
                "stay.surcharge",
                "{\"earlyCheckInPerHour\":100000,\"lateCheckOutPerHour\":100000,\"graceMinutes\":15,\"roundingBlockMinutes\":30," +
                    "\"halfDayAfterHours\":3,\"fullDayAfterHours\":6,\"extensionRequiredAfterHours\":24,\"halfDayPercent\":50," +
                    "\"fullDayPercent\":100,\"autoApplyToFolio\":$autoApply}",
            )

        private fun policy(
            key: String,
            value: String,
        ) {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values (?,'hotel-a',?,cast(? as jsonb),now(),now())",
                "policy-$key",
                key,
                value,
            )
        }

        /** CO-04: housekeeping completes the open checkout inspection of [reservationId]. */
        private fun completeInspection(reservationId: String) =
            jdbc.update(
                "update requests set status = 'completed', owner_staff_id = 'clerk' where reservation_id = ? " +
                    "and origin = 'checkout_inspection' and status not like 'cancelled%'",
                reservationId,
            )

        private fun actions(bookingId: String) =
            jdbc
                .queryForList(
                    "select action from booking_history where booking_id = ? order by created_at, action",
                    String::class.java,
                    bookingId,
                ).map {
                    it!!
                }

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)!!

        private fun purgeAfter(commonId: String) =
            jdbc.queryForObject("select purge_after from guest_common where id = ?", Timestamp::class.java, commonId)?.toInstant()

        /**
         * Decision K3: a manual Guest QR stay exists only where StayFlow is not the PMS, as before a switch to StayFlow.
         * hotel-a is external for [block] only.
         */
        private fun <T> externalPms(block: () -> T): T {
            jdbc.update("update accommodations set pms_profile_id = 'EXTERNAL' where id = 'hotel-a'")
            try {
                return block()
            } finally {
                jdbc.update("update accommodations set pms_profile_id = 'StayFlow' where id = 'hotel-a'")
            }
        }

        private fun finalizedAt(reservationId: String) =
            jdbc.queryForObject("select checkout_finalized_at from reservations where id = ?", Timestamp::class.java, reservationId)

        private fun roomStatus(roomId: String) =
            jdbc.queryForObject(
                "select s.code from rooms r join room_statuses s on s.id = r.room_status_id where r.id = ?",
                String::class.java,
                roomId,
            )

        private fun relogin() {
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        private fun room(
            id: String,
            scope: String,
            code: String,
            status: String,
        ) {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) values (?,?,?,?,?,?,now(),now())",
                id,
                scope,
                code,
                "type-$scope",
                "floor-$scope",
                "$status-$scope",
            )
        }

        private fun staff(
            id: String,
            permissions: List<String>,
            roles: List<String> = emptyList(),
            hotel: String = "hotel-a",
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,?,?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                hotel,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,?,?,now(),now())",
                id,
                hotel,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,?,0,now(),now())",
                id,
                hotel,
            )
            for (role in roles) {
                jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values (?,?,?)", id, hotel, role)
            }
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,?,?)",
                    id,
                    hotel,
                    permission,
                )
            }
        }

        /** Who was sent a task notification of [kind]. */
        private fun notified(
            kind: String,
            taskId: String,
        ) = jdbc.queryForList(
            "select staff_id from notifications where kind=? and request_id=? order by staff_id",
            String::class.java,
            kind,
            taskId,
        )

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request.with(bookingCreationKey)).andReturn().response
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            cacheControl = response.getHeader("Cache-Control")
            return if (response.contentAsString.isBlank()) json.createObjectNode() else json.readTree(response.contentAsString)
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
