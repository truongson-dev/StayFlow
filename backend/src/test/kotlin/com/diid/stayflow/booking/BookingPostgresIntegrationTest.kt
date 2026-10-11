package com.diid.stayflow.booking

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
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
import java.sql.Timestamp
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

@SpringBootTest
@AutoConfigureMockMvc
@Import(BookingPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class BookingPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val expireHolds: ExpireHoldBookingsUseCase,
        private val markNoShows: MarkNoShowBookingsUseCase,
        private val occupancy: ReadOccupancyFactsUseCase,
        private val forBilling: ReadBookingForBillingUseCase,
        private val postCharge: com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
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
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 4 }) }
            }

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh, the accommodations' default business time zone.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private val TODAY = LocalDate.parse("2026-09-25")

            // Tomorrow 14:00 to the day after next 12:00 local: two nights.
            private val CHECK_IN = Instant.parse("2026-09-26T07:00:00Z")
            private val CHECK_OUT = Instant.parse("2026-09-28T05:00:00Z")
            private val CLERK_PERMISSIONS =
                listOf(
                    "booking.booking.read",
                    "booking.booking.create",
                    "booking.booking.update",
                    "booking.booking.cancel",
                    "booking.stay.check_in",
                    // Like the receptionist template: booking responses carry folio money only with it (decision I9).
                    "billing.folio.read",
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
            fun bookingTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var otherOwner: String
        private lateinit var clerk: String
        private lateinit var creator: String
        private lateinit var viewer: String
        private val base = "/api/booking/accommodations/hotel-a"

        @BeforeEach fun seed() {
            clock.now = START
            jdbc.execute(
                "TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, reservations, rooms, " +
                    "floors, room_statuses, business_policies CASCADE",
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
                for (status in listOf("READY", "DIRTY", "MAINTENANCE")) {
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
                com.diid.stayflow.guest.GuestFixtures.insert(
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
            room("r301", "hotel-ext", "301", "READY")
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,created_at,updated_at) values ('v-ten','hotel-a','TEN','PERCENT',10,now(),now())",
            )
            staff("clerk", CLERK_PERMISSIONS)
            staff("creator", listOf("booking.booking.read", "booking.booking.create"))
            staff("viewer", listOf("booking.booking.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            creator = login("STAFF", "creator@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        @Test fun `every endpoint authenticates authorizes and stays inside its accommodation`() {
            call(get("$base/bookings"), null, expected = 401)
            call(post("$base/bookings"), null, create(), 401)
            assertEquals("BOOKING_FORBIDDEN", call(post("$base/bookings"), viewer, create(), 403)["code"].asText())
            // Walk-in also checks the guest in, so creating alone is not enough.
            call(post("$base/bookings/walk-in"), creator, walkIn("r101"), 403)
            val created = call(post("$base/bookings"), clerk, create(), 201)
            val id = created["id"].asText()
            call(post("$base/bookings/$id/confirm"), viewer, expected = 403)
            call(post("$base/bookings/$id/cancel"), creator, mapOf("reason" to "x"), 403)
            call(patch("$base/bookings/$id"), creator, mapOf("version" to 0, "note" to "x"), 403)
            assertEquals(id, call(get("$base/bookings/$id"), viewer)["id"].asText())
            // A foreign accommodation or booking is reported as missing, never as someone else's.
            assertEquals("BOOKING_NOT_FOUND", call(get("$base/bookings/$id"), otherOwner, expected = 404)["code"].asText())
            call(get("/api/booking/accommodations/hotel-b/bookings"), clerk, expected = 404)
            call(get("/api/booking/accommodations/hotel-b/bookings/$id"), otherOwner, expected = 404)
            assertEquals(0, call(get("/api/booking/accommodations/hotel-b/bookings"), otherOwner)["items"].size())
            call(
                post("/api/booking/accommodations/hotel-b/bookings"),
                otherOwner,
                create(room = "r101", type = "type-hotel-b", guest = "guest-hotel-b"),
                400,
            )
            assertEquals(1, count("select count(*) from bookings"))
        }

        @Test fun `writes need StayFlow as the accommodation's PMS`() {
            val ext = "/api/booking/accommodations/hotel-ext"
            assertEquals(0, call(get("$ext/bookings"), owner)["items"].size())
            call(get("$ext/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"), owner)
            val body = create(room = "r301", type = "type-hotel-ext", guest = "guest-hotel-ext")
            assertEquals("BOOKING_PMS_MODE_EXTERNAL", call(post("$ext/bookings"), owner, body, 409)["code"].asText())
            call(post("$ext/bookings/walk-in"), owner, walkIn("r301", "guest-hotel-ext"), 409)
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `a booker needs only a name and is found unaccented in any word order`() {
            val beforeGuests = count("select count(*) from guests")
            val ids =
                listOf(null, "", "   ").zip(listOf("r101", "r102", "r103")).map { (phone, room) ->
                    val body =
                        create(room = room, status = "CONFIRMED") - "bookerGuestId" +
                            ("booker" to mapOf("fullName" to "Nguyễn Văn Đức", "phone" to phone))
                    val created = call(post("$base/bookings"), clerk, body, 201)
                    assertEquals("Nguyễn Văn Đức", created["booker"]["fullName"].asText())
                    assertTrue(created["booker"]["phone"] == null || created["booker"]["phone"].isNull)
                    created["id"].asText()
                }
            // Without a phone or email nothing identifies an earlier profile, so each typed booker is its own guest.
            assertEquals(beforeGuests + 3, count("select count(*) from guests"))
            // An OTA sends the name unaccented, in capitals and in its own order.
            for (q in listOf("NGUYEN VAN DUC", "duc nguyen", "  Đức   NGUYỄN ", "van d")) {
                val found = call(get("$base/bookings").param("q", q), clerk)["items"].map { it["id"].asText() }
                assertEquals(ids.toSet(), found.toSet(), q)
            }
            for (q in listOf("NGUYEN VAN DUNG", "tran duc")) {
                assertEquals(0, call(get("$base/bookings").param("q", q), clerk)["items"].size(), q)
            }
        }

        @Test fun `bookings filter by a room type they hold`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-hotel-a-sup','hotel-a','SUP','Superior',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values " +
                    "('rate-hotel-a-sup','hotel-a','type-hotel-a-sup',700000,100000,50000,300000,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('r105','hotel-a','105','type-hotel-a-sup','floor-hotel-a','READY-hotel-a',now(),now()), " +
                    "('r106','hotel-a','106','type-hotel-a-sup','floor-hotel-a','READY-hotel-a',now(),now())",
            )
            val standard = call(post("$base/bookings"), clerk, create(), 201)["id"].asText()
            val superior = call(post("$base/bookings"), clerk, create(room = "r105", type = "type-hotel-a-sup"), 201)["id"].asText()
            val mixed =
                call(
                    post("$base/bookings"),
                    clerk,
                    create(room = "r102") +
                        (
                            "rooms" to
                                listOf(
                                    mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r102"),
                                    mapOf("roomTypeId" to "type-hotel-a-sup"),
                                )
                        ),
                    201,
                )["id"].asText()

            fun ids(type: String?) =
                call(get("$base/bookings").apply { if (type != null) param("roomTypeId", type) }, clerk)["items"]
                    .map { it["id"].asText() }
                    .toSet()
            assertEquals(setOf(standard, mixed), ids("type-hotel-a"))
            assertEquals(setOf(superior, mixed), ids("type-hotel-a-sup"))
            assertEquals(setOf(standard, superior, mixed), ids(null))
            assertEquals(setOf(standard, superior, mixed), ids("  "))
            assertEquals(emptySet<String>(), ids("type-hotel-b"))
        }

        @Test fun `on behalf booking keeps separate encrypted contacts and is found through either phone`() {
            val body =
                create() - "bookerGuestId" +
                    mapOf(
                        "booker" to mapOf("fullName" to "QA Booker", "phone" to "0901111122"),
                        "bookingForOther" to true,
                        "stayingGuest" to mapOf("fullName" to "QA Intended Guest", "phone" to "0903333344"),
                    )
            val created = call(post("$base/bookings"), owner, body, 201)
            val id = created["id"].asText()
            assertTrue(created["bookingForOther"].asBoolean())
            assertEquals("QA Booker", created["booker"]["fullName"].asText())
            assertEquals("0901111122", created["booker"]["phone"].asText())
            assertEquals("QA Intended Guest", created["stayingGuest"]["fullName"].asText())
            assertEquals("0903333344", created["stayingGuest"]["phone"].asText())
            assertFalse(created["booker"]["guestId"] == created["stayingGuest"]["guestId"])
            for (phone in listOf("0901111122", "0903333344", "+84 903 333 344")) {
                val found = call(get("$base/bookings").param("q", phone), owner)["items"]
                assertEquals(listOf(id), found.map { it["id"].asText() })
            }
            val stored = jdbc.queryForObject("select row_to_json(b)::text from bookings b where id = ?", String::class.java, id)!!
            for (personal in listOf("QA Booker", "QA Intended Guest", "0901111122", "0903333344")) {
                assertFalse(stored.contains(personal))
            }
            assertEquals("r101", created["rooms"][0]["roomId"].asText())
        }

        @Test fun `on behalf booking needs only the intended guest name but still a name atomically`() {
            val beforeGuests = count("select count(*) from guests")
            val body =
                create() - "bookerGuestId" +
                    mapOf(
                        "booker" to mapOf("fullName" to "QA Booker", "phone" to "0901111122"),
                        "bookingForOther" to true,
                        "stayingGuest" to mapOf("fullName" to "   "),
                    )
            val error = call(post("$base/bookings"), owner, body, 400)
            assertEquals("stayingGuest.fullName", error["params"]["field"].asText())
            assertEquals(beforeGuests, count("select count(*) from guests"))
            assertEquals(0, count("select count(*) from bookings"))
            val created =
                call(post("$base/bookings"), owner, body + ("stayingGuest" to mapOf("fullName" to "QA Intended Guest")), 201)
            assertEquals("QA Intended Guest", created["stayingGuest"]["fullName"].asText())
            assertTrue(created["stayingGuest"]["phone"] == null || created["stayingGuest"]["phone"].isNull)
            assertEquals(
                listOf(created["id"].asText()),
                call(get("$base/bookings").param("q", "qa intended"), owner)["items"].map {
                    it["id"].asText()
                },
            )
        }

        @Test fun `a booking prices its rooms opens a folio and keeps its history free of personal data`() {
            val booker = mapOf("fullName" to "Tran Thi Bich", "phone" to "0901234567")
            val body = create() - "bookerGuestId" + mapOf("booker" to booker, "note" to "Late arrival")
            val created = call(post("$base/bookings"), clerk, body, 201)
            assertEquals("HOLD", created["status"].asText())
            assertEquals("BK26-0001", created["code"].asText())
            assertEquals("${START.plus(Duration.ofMinutes(30))}", created["holdExpiresAt"].asText())
            assertEquals("Tran Thi Bich", created["booker"]["fullName"].asText())
            assertFalse(created["booker"].has("phone"))
            val room = created["rooms"][0]
            assertEquals("r101", room["roomId"].asText())
            assertEquals("PENDING", room["status"].asText())
            // R5-29: the folio's room line names the nights it is priced for.
            assertEquals(2, room["nights"].asInt())
            // R6-web-17: and the stay it covers, as hotel days (arrival to departure).
            assertEquals("2026-09-26", room["stayFrom"].asText())
            assertEquals("2026-09-28", room["stayUntil"].asText())
            assertEquals(created["roomsTotal"].asLong(), created["folio"]["total"].asLong())
            assertTrue(created["roomsTotal"].asLong() > 0)
            assertEquals("BK26-0002", call(post("$base/bookings"), clerk, create(room = "r102"), 201)["code"].asText())
            // B42: a new booker typed with a phone another guest holds is refused, naming only that guest.
            val bookerId = created["booker"]["guestId"].asText()
            val other =
                create(room = "r103") - "bookerGuestId" + ("booker" to mapOf("fullName" to "Le Van Khoa", "phone" to "0901 234 567"))
            val taken = call(post("$base/bookings"), clerk, other, 409)
            assertEquals("GUEST_PROFILE_PHONE_TAKEN", taken["code"].asText())
            assertEquals(
                mapOf("field" to "booker.phone", "guestId" to bookerId, "guestName" to "Tran Thi Bich"),
                json.convertValue(taken["params"], Map::class.java),
            )
            // The same person typed again (case and spacing aside) is still found silently.
            val same =
                create(room = "r103") - "bookerGuestId" + ("booker" to mapOf("fullName" to " tran  THI bich", "phone" to "0901234567"))
            assertEquals(bookerId, call(post("$base/bookings"), clerk, same, 201)["booker"]["guestId"].asText())

            val history =
                jdbc.queryForList(
                    "select action, detail::text as detail from booking_history where booking_id = ?",
                    created["id"].asText(),
                )
            assertEquals(listOf("created"), history.map { it["action"] })
            for (row in history) {
                val detail = row["detail"] as String
                assertFalse(detail.contains("Tran") || detail.contains("0901234567") || detail.contains("Late arrival"), detail)
            }
            val audit =
                jdbc.queryForMap(
                    "select action_code, actor_type, details::text as details from hotel_audit_events where target_type='booking' and target_id=?",
                    created["id"].asText(),
                )
            assertEquals("booking.created", audit["action_code"])
            assertEquals("STAFF", audit["actor_type"])
            val auditDetails = audit["details"] as String
            assertFalse(auditDetails.contains("Tran") || auditDetails.contains("0901234567") || auditDetails.contains("Late arrival"))
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from hotel_audit_event_links l join hotel_audit_events e on e.id=l.event_id " +
                        "where e.target_id=? and l.entity_type='room' and l.entity_id='r101'",
                    Int::class.java,
                    created["id"].asText(),
                ),
            )
            assertEquals("HOLD", forBilling.execute("hotel-a", created["id"].asText())!!.status)
            assertNull(forBilling.execute("hotel-b", created["id"].asText()))

            // Input is strict and names the failing field.
            assertEquals("unexpected", call(post("$base/bookings"), clerk, create() + ("unexpected" to 1), 400)["params"]["field"].asText())
            assertEquals("rooms[0].roomTypeId", call(post("$base/bookings"), clerk, create(type = "nope"), 400)["params"]["field"].asText())
            val past = create() + mapOf("checkIn" to "${START.minus(Duration.ofMinutes(16))}")
            assertEquals("BOOKING_CHECK_IN_IN_PAST", call(post("$base/bookings"), clerk, past, 400)["code"].asText())
        }

        @Test fun `rooms cannot be double booked even by concurrent requests`() {
            val results = race(2) { call(post("$base/bookings"), clerk, create(status = "CONFIRMED"), null) }
            assertEquals(listOf(201, 409), results.map { it.first }.sorted())
            val failure = results.first { it.first == 409 }.second
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", failure["code"].asText())
            assertEquals("r101", failure["params"]["roomId"].asText())
            // Error params stay flat: the reasons travel as one comma-separated string.
            assertEquals("BOOKED", failure["params"]["reasons"].asText())
            assertEquals(1, count("select count(*) from bookings"))
            assertEquals(1, count("select count(*) from folios"))
            // Touching stays [in, out) do not collide.
            val next = create() + mapOf("checkIn" to "$CHECK_OUT", "checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1))}")
            call(post("$base/bookings"), clerk, next, 201)

            val availability = call(get("$base/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"), viewer)
            val byRoom = availability["items"].associate { it["roomId"].asText() to it }
            assertFalse(byRoom.getValue("r101")["available"].asBoolean())
            assertEquals(listOf("BOOKED"), byRoom.getValue("r101")["reasons"].map { it.asText() })
            assertTrue(byRoom.getValue("r102")["available"].asBoolean())
            assertTrue(byRoom.getValue("r103")["available"].asBoolean())
            assertEquals(listOf("MAINTENANCE"), byRoom.getValue("r104")["reasons"].map { it.asText() })
            assertEquals("MAINTENANCE", call(post("$base/bookings"), clerk, create(room = "r104"), 409)["params"]["reasons"].asText())

            // A Guest QR stay of the reservation context also holds its room.
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,code,room_id,starts_at,expires_at) values ('GUEST_QR','res-1','hotel-a','QR000001','r102',?,?)",
                Timestamp.from(CHECK_IN.plus(Duration.ofHours(2))),
                Timestamp.from(CHECK_OUT.plus(Duration.ofDays(1))),
            )
            val stay = call(post("$base/bookings"), clerk, create(room = "r102"), 409)
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", stay["code"].asText())
            assertEquals("RESERVATION_STAY", stay["params"]["reasons"].asText())
            val reasons = call(get("$base/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT&roomTypeId=type-hotel-a"), viewer)["items"]
            assertEquals(listOf("RESERVATION_STAY"), reasons.first { it["roomId"].asText() == "r102" }["reasons"].map { it.asText() })
        }

        @Test fun `walk-ins confirm and check in now into a ready room`() {
            val tomorrow = "2026-09-26T05:00:00Z"
            val dirty = call(post("$base/bookings/walk-in"), clerk, walkIn("r103") + ("checkOut" to tomorrow), 409)
            assertEquals("BOOKING_ROOM_NOT_READY", dirty["code"].asText())
            val walkIn = call(post("$base/bookings/walk-in"), clerk, walkIn("r101") + ("checkOut" to tomorrow), 201)
            assertEquals("CONFIRMED", walkIn["status"].asText())
            assertEquals("WALKIN", walkIn["source"].asText())
            assertEquals("$START", walkIn["checkIn"].asText())
            assertEquals("DAY", walkIn["rooms"][0]["ratePlan"].asText())
            assertNull(walkIn["holdExpiresAt"].textValue())
            call(post("$base/bookings/walk-in"), clerk, walkIn("r101") + ("checkOut" to tomorrow), 409)
        }

        @Test fun `a day-rate stay leaves on a later date than it arrives`() {
            // CO-09: a DAY room checking out on its arrival date would pay the arrival night (to the next noon) and a
            // late fee from the booked time; a same-day stay is sold by the hour.
            fun refused(response: JsonNode) {
                assertEquals("BOOKING_INVALID_INPUT", response["code"].asText())
                assertEquals("checkOut", response["params"]["field"].asText())
                assertEquals("DAY_RATE_REQUIRES_LATER_DATE", response["params"]["reason"].asText())
            }
            // Today 10:00 to 18:00 at the desk.
            refused(call(post("$base/bookings/walk-in"), clerk, walkIn("r101") + ("checkOut" to "2026-09-25T11:00:00Z"), 400))
            // Tomorrow 14:00 to 22:00: on DAY, and with no plan (eight hours price as DAY).
            val sameDay = create() + ("checkOut" to "2026-09-26T15:00:00Z")

            fun rooms(plan: String) = listOf(mapOf("roomTypeId" to "type-hotel-a", "roomId" to "r101", "ratePlan" to plan))
            refused(call(post("$base/bookings"), clerk, sameDay + ("rooms" to rooms("DAY")), 400))
            refused(call(post("$base/bookings"), clerk, sameDay, 400))
            assertEquals(0, count("select count(*) from bookings"))
            val hourly = call(post("$base/bookings"), clerk, sameDay + ("rooms" to rooms("HOUR")), 201)
            assertEquals("HOUR", hourly["rooms"][0]["ratePlan"].asText())
            // An edit cannot bring a day-rate booking back to its arrival date either.
            val nightly = call(post("$base/bookings"), clerk, create(room = "r102"), 201)
            val id = nightly["id"].asText()
            refused(call(patch("$base/bookings/$id"), clerk, mapOf("version" to 0, "checkOut" to "2026-09-26T15:00:00Z"), 400))
            val oneNight = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 0, "checkOut" to "2026-09-27T05:00:00Z"), 200)
            assertEquals(1, oneNight["rooms"][0]["nights"].asInt())
        }

        @Test fun `missing malformed and unordered stay dates have distinct reasons`() {
            val original = create()
            val cases =
                listOf(
                    Triple(original - "checkIn", "checkIn", "CHECK_IN_REQUIRED"),
                    Triple(original - "checkOut", "checkOut", "CHECK_OUT_REQUIRED"),
                    Triple(original + ("checkOut" to null), "checkOut", "CHECK_OUT_REQUIRED"),
                    Triple(original + ("checkIn" to "2026-09-26T14:00:00"), "checkIn", "INVALID_DATE_TIME_FORMAT"),
                    Triple(original + ("checkOut" to 123), "checkOut", "INVALID_DATE_TIME_FORMAT"),
                    Triple(original + ("checkOut" to ""), "checkOut", "INVALID_DATE_TIME_FORMAT"),
                    Triple(original + ("checkOut" to CHECK_IN.toString()), "checkOut", "CHECK_OUT_MUST_BE_AFTER_CHECK_IN"),
                    Triple(original + ("checkOut" to CHECK_IN.minusSeconds(1).toString()), "checkOut", "CHECK_OUT_MUST_BE_AFTER_CHECK_IN"),
                )
            cases.forEach { (body, field, reason) ->
                val error = call(post("$base/bookings"), clerk, body, 400)
                assertEquals("BOOKING_INVALID_INPUT", error["code"].asText())
                assertEquals(field, error["params"]["field"].asText())
                assertEquals(reason, error["params"]["reason"].asText())
            }
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `a stay at the duration limit has its own check-out refusal reason`() {
            val checkIn = Instant.parse(create()["checkIn"].toString())
            val tooLong = create() + ("checkOut" to checkIn.plus(Duration.ofDays(366)).toString())
            val refused = call(post("$base/bookings"), clerk, tooLong, 400)
            assertEquals("BOOKING_INVALID_INPUT", refused["code"].asText())
            assertEquals("checkOut", refused["params"]["field"].asText())
            assertEquals("STAY_DURATION_LIMIT_EXCEEDED", refused["params"]["reason"].asText())
            assertEquals(0, count("select count(*) from bookings"))
        }

        @Test fun `a same-day day-rate booking made before the rule stays editable until its dates or plan change`() {
            val sameDay = create() + ("checkOut" to "2026-09-26T15:00:00Z")

            fun rooms(
                room: String,
                plan: String? = null,
                rowId: String? = null,
            ) = listOf(
                mapOf("bookingRoomId" to rowId, "roomTypeId" to "type-hotel-a", "roomId" to room, "ratePlan" to plan).filterValues {
                    it !=
                        null
                },
            )
            val legacy = call(post("$base/bookings"), clerk, sameDay + ("rooms" to rooms("r101", "HOUR")), 201)
            val id = legacy["id"].asText()
            val row = legacy["rooms"][0]["id"].asText()
            // A row sold on DAY for its arrival date before CO-09 (prod has such rows).
            jdbc.update("UPDATE reservations SET rate_plan = 'DAY' WHERE booking_id = ?", id)
            call(patch("$base/bookings/$id"), clerk, mapOf("version" to 0, "note" to "Late flight"), 200)
            // The edit form sends the rooms back as they are, with or without their plan.
            call(patch("$base/bookings/$id"), clerk, mapOf("version" to 1, "rooms" to rooms("r102", rowId = row)), 200)
            val kept = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 2, "rooms" to rooms("r102", "DAY", row)), 200)
            assertEquals("DAY", kept["rooms"][0]["ratePlan"].asText())
            assertEquals("Late flight", kept["note"].asText())
            // New dates are held to the rule, and so is a row switched to DAY or added on DAY.
            val refused = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 3, "checkOut" to "2026-09-26T14:00:00Z"), 400)
            assertEquals("checkOut", refused["params"]["field"].asText())
            val hourly = call(post("$base/bookings"), clerk, sameDay + ("rooms" to rooms("r101", "HOUR")), 201)
            val hourlyId = hourly["id"].asText()
            val hourlyRow = hourly["rooms"][0]["id"].asText()
            call(patch("$base/bookings/$hourlyId"), clerk, mapOf("version" to 0, "rooms" to rooms("r101", "DAY", hourlyRow)), 400)
            val added = rooms("r101", rowId = hourlyRow) + rooms("r103", "DAY")
            call(patch("$base/bookings/$hourlyId"), clerk, mapOf("version" to 0, "rooms" to added), 400)
            assertEquals("HOUR", call(get("$base/bookings/$hourlyId"), clerk, expected = 200)["rooms"][0]["ratePlan"].asText())
        }

        @Test fun `edits are versioned repriced and follow the booking state`() {
            val created = call(post("$base/bookings"), clerk, create(), 201)
            val id = created["id"].asText()
            val stale = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 3, "note" to "x"), 409)
            assertEquals("BOOKING_STALE_VERSION", stale["code"].asText())
            assertEquals("version", call(patch("$base/bookings/$id"), clerk, mapOf("note" to "x"), 400)["params"]["field"].asText())
            val longer =
                call(
                    patch("$base/bookings/$id"),
                    clerk,
                    mapOf(
                        "version" to 0,
                        "checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1))}",
                    ),
                    200,
                )
            assertEquals(1, longer["version"].asLong())
            assertTrue(longer["roomsTotal"].asLong() > created["roomsTotal"].asLong())
            assertEquals(longer["roomsTotal"].asLong(), longer["folio"]["total"].asLong())
            val roomId = longer["rooms"][0]["id"].asText()
            val moved =
                call(
                    patch("$base/bookings/$id"),
                    clerk,
                    mapOf(
                        "version" to 1,
                        "rooms" to listOf(mapOf("bookingRoomId" to roomId, "roomId" to "r102")),
                    ),
                    200,
                )
            assertEquals("r102", moved["rooms"][0]["roomId"].asText())
            assertEquals(roomId, moved["rooms"][0]["id"].asText())
            assertEquals(listOf("created", "room_assigned", "updated", "updated"), actions(id))

            val confirmed = call(post("$base/bookings/$id/confirm"), clerk, expected = 200)
            assertEquals("CONFIRMED", confirmed["status"].asText())
            val again = call(post("$base/bookings/$id/confirm"), clerk, expected = 409)
            assertEquals("BOOKING_INVALID_STATE", again["code"].asText())
            assertEquals("CONFIRMED", again["params"]["status"].asText())
            call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Guest asked"), 200)
            call(patch("$base/bookings/$id"), clerk, mapOf("version" to 4, "note" to "x"), 409).let {
                assertEquals("BOOKING_INVALID_STATE", it["code"].asText())
                assertEquals("CANCELLED", it["params"]["status"].asText())
            }
            // The cancelled row frees the room.
            call(post("$base/bookings"), clerk, create(room = "r102"), 201)
        }

        @Test fun `creation key replays once with voucher and conflicts on changed input`() {
            val body = create(status = "CONFIRMED") + ("voucherCode" to "TEN")

            fun keyed(
                value: Map<String, Any?> = body,
                expected: Int = 201,
            ) = call(post("$base/bookings").header("Idempotency-Key", "create-once"), clerk, value, expected)
            val first = keyed()
            // A committed response may be lost; expiry or deactivation must not redeem it again.
            jdbc.update("update vouchers set is_active = false where id = 'v-ten'")
            val second = keyed()
            assertEquals(first["id"], second["id"])
            assertEquals(1, usedCount())
            assertEquals(1, count("select count(*) from booking_creation_requests"))
            assertEquals(listOf("created"), actions(first["id"].asText()))
            assertEquals("BOOKING_IDEMPOTENCY_CONFLICT", keyed(body + ("note" to "changed"), 409)["code"].asText())
            call(post("$base/bookings").header("Idempotency-Key", "create-once"), viewer, body, 403)
            call(post("$base/bookings").header("Idempotency-Key", " "), clerk, body, 400)
            call(post("$base/bookings").header("Idempotency-Key", "x".repeat(201)), clerk, body, 400)
        }

        @Test fun `creation without a key is refused so a double submit cannot open two bookings`() {
            val before = count("select count(*) from bookings")
            repeat(2) {
                // Sent past the test helper, which would otherwise add a fresh key.
                val response =
                    mvc
                        .perform(
                            post("$base/bookings")
                                .header("Authorization", "Bearer $clerk")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json.writeValueAsBytes(create())),
                        ).andReturn()
                        .response
                assertEquals(400, response.status, response.contentAsString)
                val error = json.readTree(response.contentAsString)
                assertEquals("BOOKING_INVALID_INPUT", error["code"].asText())
                assertEquals("Idempotency-Key", error["params"]["field"].asText())
            }
            assertEquals(before, count("select count(*) from bookings"))
        }

        @Test fun `failure recording creation identity rolls back booking folio and voucher together`() {
            val before = count("select count(*) from bookings")
            jdbc.execute(
                "CREATE FUNCTION reject_creation_identity() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''test rollback''; END'",
            )
            jdbc.execute(
                "CREATE TRIGGER reject_creation_identity BEFORE INSERT ON booking_creation_requests FOR EACH ROW EXECUTE FUNCTION reject_creation_identity()",
            )
            val body = create(status = "CONFIRMED") + ("voucherCode" to "TEN")
            try {
                val response =
                    runCatching {
                        call(post("$base/bookings").header("Idempotency-Key", "rollback-key"), clerk, body, null)
                    }
                assertTrue(response.isFailure || response.getOrThrow()["_status"].asInt() >= 500)
                assertEquals(before, count("select count(*) from bookings"))
                assertEquals(0, usedCount())
                assertEquals(0, count("select count(*) from booking_creation_requests"))
            } finally {
                jdbc.execute("DROP TRIGGER reject_creation_identity ON booking_creation_requests")
                jdbc.execute("DROP FUNCTION reject_creation_identity()")
            }
            call(post("$base/bookings").header("Idempotency-Key", "rollback-key"), clerk, body, 201)
            assertEquals(1, usedCount())
        }

        @Test fun `concurrent keyed creations produce one booking and one voucher redemption`() {
            val body = create(status = "CONFIRMED") + ("voucherCode" to "TEN")
            val gate = java.util.concurrent.CountDownLatch(1)
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val results =
                    (1..2).map {
                        pool.submit(
                            java.util.concurrent.Callable {
                                gate.await()
                                call(post("$base/bookings").header("Idempotency-Key", "concurrent-create"), clerk, body, 201)["id"].asText()
                            },
                        )
                    }
                gate.countDown()
                assertEquals(1, results.map { it.get(30, java.util.concurrent.TimeUnit.SECONDS) }.toSet().size)
                assertEquals(1, usedCount())
                assertEquals(1, count("select count(*) from booking_creation_requests"))
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `failed creation does not reserve a key and a different actor owns a separate namespace`() {
            val body = create(status = "CONFIRMED") + ("voucherCode" to "TEN")
            jdbc.update("update vouchers set is_active = false where id = 'v-ten'")
            call(post("$base/bookings").header("Idempotency-Key", "retry-key"), clerk, body, 409)
            assertEquals(0, count("select count(*) from booking_creation_requests"))
            jdbc.update("update vouchers set is_active = true where id = 'v-ten'")
            val first = call(post("$base/bookings").header("Idempotency-Key", "retry-key"), clerk, body, 201)
            val other =
                call(post("$base/bookings").header("Idempotency-Key", "retry-key"), owner, create(room = "r103", status = "CONFIRMED"), 201)
            assertTrue(first["id"] != other["id"])
        }

        @Test fun `vouchers are redeemed removed and released with the booking`() {
            val created = call(post("$base/bookings"), clerk, create() + ("voucherCode" to "ten"), 201)
            val id = created["id"].asText()
            assertEquals("TEN", created["voucherCode"].asText())
            assertEquals(1, usedCount())
            val total = created["roomsTotal"].asLong()
            assertEquals(total - total / 10, created["folio"]["total"].asLong())
            assertEquals(1, count("select count(*) from folio_charges where type = 'DISCOUNT'"))

            val removed = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 0, "voucherCode" to null), 200)
            assertTrue(removed["voucherCode"].isNull)
            assertEquals(0, usedCount())
            assertEquals(total, removed["folio"]["total"].asLong())
            assertEquals(0, count("select count(*) from folio_charges where type = 'DISCOUNT'"))
            // A PATCH without the field keeps the voucher state.
            call(patch("$base/bookings/$id"), clerk, mapOf("version" to 1, "voucherCode" to "TEN"), 200)
            call(patch("$base/bookings/$id"), clerk, mapOf("version" to 2, "note" to "vip"), 200).let {
                assertEquals("TEN", it["voucherCode"].asText())
            }
            assertEquals(1, usedCount())
            call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Changed plans"), 200)
            assertEquals(0, usedCount())
        }

        @Test fun `an applied voucher survives expiry and deactivation but not a stay below its minimum spend`() {
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val created = call(post("$base/bookings"), clerk, create() + mapOf("rooms" to rooms, "voucherCode" to "TEN"), 201)
            val id = created["id"].asText()
            val twoRooms = created["roomsTotal"].asLong()
            assertEquals(twoRooms - twoRooms / 10, created["folio"]["total"].asLong())
            // After booking, the owner switches the voucher off, it expires and its minimum becomes the two-room stay.
            jdbc.update(
                "update vouchers set is_active = false, valid_to = ?, min_spend = ? where id = 'v-ten'",
                java.sql.Timestamp.from(START.minusSeconds(1)),
                twoRooms,
            )
            // A new booking can no longer apply it.
            val fresh = call(post("$base/bookings"), clerk, create(room = "r103") + ("voucherCode" to "TEN"), 409)
            assertEquals("PRICING_VOUCHER_INACTIVE", fresh["code"].asText())
            // Re-pricing the booking that holds it keeps the discount.
            val later = CHECK_OUT.plus(Duration.ofDays(1))
            val longer = call(patch("$base/bookings/$id"), clerk, mapOf("version" to 0, "checkOut" to "$later"), 200)
            val longerTotal = longer["roomsTotal"].asLong()
            assertEquals("TEN", longer["voucherCode"].asText())
            assertEquals(longerTotal - longerTotal / 10, longer["folio"]["total"].asLong())
            // Dropping a room loses its share of the voucher; the room left keeps its own though it is below the minimum.
            val kept = longer["rooms"].first { it["roomId"].asText() == "r101" }["id"].asText()
            val shrunk =
                call(
                    patch("$base/bookings/$id"),
                    clerk,
                    mapOf(
                        "version" to longer["version"].asLong(),
                        "rooms" to listOf(mapOf("bookingRoomId" to kept, "roomId" to "r101")),
                    ),
                    200,
                )
            assertEquals(1, shrunk["rooms"].count { it["status"].asText() != "CANCELLED" })
            assertEquals("TEN", shrunk["voucherCode"].asText())
            val left = shrunk["roomsTotal"].asLong()
            assertTrue(left < twoRooms)
            assertEquals(left - left / 10, shrunk["folio"]["total"].asLong())
            assertEquals(1, usedCount())
            // A later edit that changes no price keeps the share as it is.
            val noted = mapOf("version" to shrunk["version"].asLong(), "note" to "vip")
            assertEquals(left - left / 10, call(patch("$base/bookings/$id"), clerk, noted, 200)["folio"]["total"].asLong())
        }

        @Test fun `a cancelled booking keeps all the money paid and charges nothing more`() {
            val created = call(post("$base/bookings"), clerk, create(status = "CONFIRMED"), 201)
            val id = created["id"].asText()
            deposit(id, 200_000)
            assertEquals("reason", call(post("$base/bookings/$id/cancel"), clerk, emptyMap<String, Any>(), 400)["params"]["field"].asText())
            // The desk no longer types a fee.
            val typed = mapOf("reason" to "Guest asked", "cancellationFee" to 50_000)
            assertEquals("cancellationFee", call(post("$base/bookings/$id/cancel"), clerk, typed, 400)["params"]["field"].asText())
            val cancelled = call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Guest asked"), 200)
            assertEquals("CANCELLED", cancelled["status"].asText())
            assertEquals("Guest asked", cancelled["cancelReason"].asText())
            assertEquals("CANCELLED", cancelled["rooms"][0]["status"].asText())
            assertEquals("CLOSED", cancelled["folio"]["status"].asText())
            assertEquals(200_000, cancelled["folio"]["total"].asLong())
            assertEquals(0, cancelled["folio"]["balance"].asLong())
            assertEquals(1, count("select count(*) from payments"))
            assertEquals(listOf("Phí hủy phòng"), feeDescriptions(id))
            val detail = jdbc.queryForObject("select detail::text from booking_history where action = 'cancelled'", String::class.java)!!
            assertTrue(detail.contains("200000"), detail)
            call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "again"), 409)
        }

        @Test fun `jobs expire holds and mark no-shows`() {
            val hold = call(post("$base/bookings"), clerk, create() + ("voucherCode" to "TEN"), 201)["id"].asText()
            val soon = create(room = "r102", status = "CONFIRMED") + mapOf("checkIn" to "${START.plus(Duration.ofHours(1))}")
            val confirmed = call(post("$base/bookings"), clerk, soon, 201)["id"].asText()
            assertEquals(0, expireHolds.execute())
            clock.now = START.plus(Duration.ofMinutes(30))
            relogin()
            // An expired hold no longer blocks its room, even before the job runs, and can no longer be confirmed.
            assertTrue(availability("r101"))
            assertEquals("HOLD_EXPIRED", call(post("$base/bookings/$hold/confirm"), clerk, expected = 409)["params"]["reason"].asText())
            assertEquals(1, expireHolds.execute())
            assertEquals(0, expireHolds.execute())
            val expired = call(get("$base/bookings/$hold"), viewer)
            assertEquals("CANCELLED", expired["status"].asText())
            assertEquals("HOLD_EXPIRED", expired["cancelReason"].asText())
            // A booking.booking.read-only viewer sees no folio money nor room prices (decision I9); the clerk does.
            assertTrue(expired["folio"].isNull)
            assertTrue(expired["roomsTotal"].isNull)
            assertTrue(expired["rooms"].all { it["baseAmount"].isNull && it["roomTotal"].isNull })
            val priced = call(get("$base/bookings/$hold"), clerk)
            assertEquals("CLOSED", priced["folio"]["status"].asText())
            assertTrue(priced["roomsTotal"].isNumber)
            assertTrue(priced["rooms"].all { it["baseAmount"].isNumber && it["roomTotal"].isNumber })
            assertEquals(0, usedCount())
            assertEquals(listOf("created", "expired"), actions(hold))

            // Not on the evening of the arrival: at the close of its business day, 06:00 on the 26th local (B36).
            clock.now = START.plus(Duration.ofHours(20)).minusSeconds(1)
            assertEquals(0, markNoShows.execute())
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            relogin()
            val noShow = call(get("$base/bookings/$confirmed"), viewer)
            assertEquals("NO_SHOW", noShow["status"].asText())
            assertEquals("NO_SHOW", noShow["rooms"][0]["status"].asText())
            assertEquals(listOf("created", "no_show"), actions(confirmed))
            // Nothing was paid, so nothing is lost and nothing is owed.
            val charged = call(get("$base/bookings/$confirmed"), clerk)
            assertEquals(0, charged["folio"]["total"].asLong())
            assertEquals("CLOSED", charged["folio"]["status"].asText())
            assertEquals(emptyList<String>(), feeDescriptions(confirmed))
        }

        @Test fun `a no-show keeps the deposit, and reinstating it puts the money back on the stay`() {
            val noShow = create(room = "r102", status = "CONFIRMED") + mapOf("checkIn" to "${START.plus(Duration.ofHours(1))}")
            val id = call(post("$base/bookings"), clerk, noShow, 201)["id"].asText()
            val roomTotal = call(get("$base/bookings/$id"), clerk)["roomsTotal"].asLong()
            deposit(id, 200_000)
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            clock.now = START.plus(Duration.ofHours(22))
            relogin()
            val kept = call(get("$base/bookings/$id"), owner)
            assertEquals(200_000, kept["folio"]["total"].asLong())
            assertEquals(0, kept["folio"]["balance"].asLong())
            assertEquals("CLOSED", kept["folio"]["status"].asText())
            assertEquals(listOf("Phí không đến"), feeDescriptions(id))
            val reinstate = "$base/bookings/$id/reinstate"
            // B88: the detail says whether the desk may reinstate now.
            assertTrue(call(get("$base/bookings/$id"), clerk)["reinstatable"].asBoolean())
            call(post(reinstate), viewer, expected = 403)
            // Giving the kept money back changes the folio, so it needs billing.folio.adjust on top of the booking update.
            assertEquals("BOOKING_FORBIDDEN", call(post(reinstate), clerk, expected = 403)["code"].asText())
            assertEquals("NO_SHOW", call(get("$base/bookings/$id"), owner)["status"].asText())
            assertEquals(listOf("Phí không đến"), feeDescriptions(id))
            // The guest turns up at 07:00 while r102 is sold to someone else from now: nothing changes.
            val taken = create(room = "r102", status = "CONFIRMED") + ("checkIn" to "${clock.now}")
            val other = call(post("$base/bookings"), clerk, taken, 201)["id"].asText()
            staff("reinstater", listOf("booking.booking.read", "booking.booking.update", "billing.folio.read", "billing.folio.adjust"))
            val reinstater = login("STAFF", "reinstater@example.test", "hotel-a")
            assertEquals("BOOKING_ROOM_NOT_AVAILABLE", call(post(reinstate), reinstater, expected = 409)["code"].asText())
            assertEquals("NO_SHOW", call(get("$base/bookings/$id"), owner)["status"].asText())
            call(post("$base/bookings/$other/cancel"), clerk, mapOf("reason" to "Guest cancelled"))

            val back = call(post(reinstate), reinstater)
            assertEquals("CONFIRMED", back["status"].asText())
            assertEquals("${clock.now}", back["checkIn"].asText())
            assertEquals("PENDING", back["rooms"][0]["status"].asText())
            assertEquals("OPEN", back["folio"]["status"].asText())
            assertEquals(back["roomsTotal"].asLong(), back["folio"]["total"].asLong())
            assertEquals(back["roomsTotal"].asLong() - 200_000, back["folio"]["balance"].asLong())
            assertEquals(1, count("select count(*) from payments"))
            assertTrue(back["roomsTotal"].asLong() <= roomTotal)
            assertEquals(emptyList<String>(), feeDescriptions(id))
            assertEquals(listOf("created", "no_show", "reinstated"), actions(id))
            assertFalse(availability("r102"))
            // Reinstated once; the next business day it is a no-show again and no longer reinstatable.
            assertEquals("BOOKING_INVALID_STATE", call(post(reinstate), owner, expected = 409)["code"].asText())
            clock.now = START.plus(Duration.ofHours(44))
            assertEquals(1, markNoShows.execute())
            clock.now = START.plus(Duration.ofHours(44)).plusSeconds(1)
            relogin()
            assertEquals("NO_SHOW", call(get("$base/bookings/$id"), owner)["status"].asText())
            assertEquals(listOf("Phí không đến"), feeDescriptions(id))
            clock.now = START.plus(Duration.ofHours(68))
            relogin()
            assertFalse(call(get("$base/bookings/$id"), owner)["reinstatable"].asBoolean())
            val closed = call(post(reinstate), owner, expected = 409)
            assertEquals("BOOKING_INVALID_STATE", closed["code"].asText())
            assertEquals("REINSTATE_CLOSED", closed["params"]["reason"].asText())
        }

        @Test fun `a no-show nothing was paid for is reinstated by the desk alone`() {
            val noShow = create(room = "r102", status = "CONFIRMED") + mapOf("checkIn" to "${START.plus(Duration.ofHours(1))}")
            val id = call(post("$base/bookings"), clerk, noShow, 201)["id"].asText()
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            clock.now = START.plus(Duration.ofHours(22))
            relogin()
            assertEquals("CONFIRMED", call(post("$base/bookings/$id/reinstate"), clerk)["status"].asText())
        }

        @Test fun `dropping a room keeps its share of the money paid by room price and cancelling keeps the rest`() {
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val created = call(post("$base/bookings"), clerk, create(status = "CONFIRMED") + ("rooms" to rooms), 201)
            val id = created["id"].asText()
            assertEquals(listOf(1_000_000L, 1_000_000L), created["rooms"].map { it["roomTotal"].asLong() })
            deposit(id, 500_000)

            val kept = created["rooms"].first { it["roomId"].asText() == "r101" }["id"].asText()
            val dropped = created["rooms"].first { it["roomId"].asText() == "r102" }["id"].asText()
            val keep = listOf(mapOf("bookingRoomId" to kept, "roomId" to "r101"))
            val shrink = mapOf("version" to created["version"].asLong(), "rooms" to keep)
            assertEquals(1_250_000, call(post("$base/bookings/$id/preview-update"), owner, shrink)["proposedTotal"].asLong())
            val shrunk = call(patch("$base/bookings/$id"), clerk, shrink, 200)
            assertEquals("CANCELLED", shrunk["rooms"].first { it["id"].asText() == dropped }["status"].asText())
            assertEquals(1_000_000, shrunk["roomsTotal"].asLong())
            assertEquals(1_250_000, shrunk["folio"]["total"].asLong())
            assertEquals(750_000, shrunk["folio"]["balance"].asLong())
            assertEquals(listOf("Phí hủy phòng"), feeDescriptions(id))
            assertEquals(
                dropped,
                jdbc.queryForObject("select origin_reservation_id from folio_charges where type = 'CANCELLATION_FEE'", String::class.java),
            )
            val updated = jdbc.queryForObject("select detail::text from booking_history where action = 'updated'", String::class.java)!!
            assertTrue(updated.contains("\"$dropped\": 250000"), updated)

            val cancelled = call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Guest asked"), 200)
            assertEquals("CANCELLED", cancelled["status"].asText())
            assertEquals(500_000, cancelled["folio"]["total"].asLong())
            assertEquals(0, cancelled["folio"]["balance"].asLong())
            assertEquals("CLOSED", cancelled["folio"]["status"].asText())
            assertEquals(listOf("Phí hủy phòng", "Phí hủy phòng"), feeDescriptions(id))
        }

        @Test fun `a cancelled group splits what it keeps across its rooms by room price`() {
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val created = call(post("$base/bookings"), clerk, create(status = "CONFIRMED") + ("rooms" to rooms), 201)
            val id = created["id"].asText()
            deposit(id, 300_001)
            call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Guest asked"), 200)
            val shares = jdbc.queryForList("select origin_reservation_id, amount from folio_charges where type = 'CANCELLATION_FEE'")
            assertEquals(listOf(150_000L, 150_001L), shares.map { (it["amount"] as Number).toLong() }.sorted())
            assertEquals(created["rooms"].map { it["id"].asText() }.toSet(), shares.map { it["origin_reservation_id"] }.toSet())
        }

        @Test fun `dropping a room nothing was paid for costs nothing`() {
            val rooms = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val created = call(post("$base/bookings"), clerk, create(status = "CONFIRMED") + ("rooms" to rooms), 201)
            val kept = created["rooms"].first { it["roomId"].asText() == "r101" }["id"].asText()
            val keep = listOf(mapOf("bookingRoomId" to kept, "roomId" to "r101"))
            val id = created["id"].asText()
            val shrunk = call(patch("$base/bookings/$id"), clerk, mapOf("version" to created["version"].asLong(), "rooms" to keep), 200)
            assertEquals(1_000_000, shrunk["folio"]["total"].asLong())
            assertEquals(emptyList<String>(), feeDescriptions(id))
        }

        @Test fun `money labelled to a staying room is out of reach of the room given up`() {
            val created = group("r101", "r102")
            val id = created["id"].asText()
            val (kept, _) = sides(created, "r101")
            labelled(id, kept, 1_000_000)
            val shrunk = keepOnly(created, "r101")
            assertEquals(emptyList<String>(), feeDescriptions(id))
            assertEquals(1_000_000, shrunk["folio"]["total"].asLong())
            assertEquals(0, shrunk["folio"]["balance"].asLong())
        }

        @Test fun `money labelled to the room given up stays with that room`() {
            val created = group("r101", "r102")
            val id = created["id"].asText()
            val (_, dropped) = sides(created, "r101")
            labelled(id, dropped, 500_000)
            val preview = mapOf("version" to created["version"].asLong(), "rooms" to keeping(created, "r101"))
            assertEquals(1_500_000, call(post("$base/bookings/$id/preview-update"), owner, preview)["proposedTotal"].asLong())
            val shrunk = keepOnly(created, "r101")
            assertEquals(1_500_000, shrunk["folio"]["total"].asLong())
            assertEquals(dropped, feeOrigins(id).single())
        }

        @Test fun `only money without a label splits by room price`() {
            val created = group("r101", "r102")
            val id = created["id"].asText()
            val (kept, dropped) = sides(created, "r101")
            labelled(id, dropped, 300_000)
            labelled(id, kept, 700_000)
            deposit(id, 400_000)
            val shrunk = keepOnly(created, "r101")
            assertEquals(1_500_000, shrunk["folio"]["total"].asLong())
            assertEquals(dropped, feeOrigins(id).single())
        }

        @Test fun `a booking-level price correction stays out of what a dropped room keeps`() {
            val created = group("r101", "r102")
            val id = created["id"].asText()
            val (kept, _) = sides(created, "r101")
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount," +
                    "origin_reservation_id,money_kind,created_at,updated_at) select 'price-cut',accommodation_id,id,'ADJUSTMENT'," +
                    "'Giảm giá',1,-200000,-200000,?,'STAY',now(),now() from folios where booking_id=?",
                kept,
                id,
            )
            deposit(id, 500_000)
            val preview = mapOf("version" to created["version"].asLong(), "rooms" to keeping(created, "r101"))
            assertEquals(1_050_000, call(post("$base/bookings/$id/preview-update"), owner, preview)["proposedTotal"].asLong())
            assertEquals(1_050_000, keepOnly(created, "r101")["folio"]["total"].asLong())
        }

        @Test fun `a room dropped together with a date change loses its voucher share`() {
            fixedVoucher("FIX", 300_000, minSpend = 3_000_000)
            val created = group("r101", "r102", "r103", voucher = "FIX")
            val id = created["id"].asText()
            assertEquals(2_700_000, created["folio"]["total"].asLong())
            val change =
                mapOf(
                    "version" to created["version"].asLong(),
                    "rooms" to keeping(created, "r101", "r102"),
                    "checkIn" to "${CHECK_IN.plus(Duration.ofDays(1))}",
                    "checkOut" to "${CHECK_OUT.plus(Duration.ofDays(1))}",
                )
            assertEquals(1_800_000, call(post("$base/bookings/$id/preview-update"), owner, change)["proposedTotal"].asLong())
            assertEquals(1_800_000, call(patch("$base/bookings/$id"), clerk, change, 200)["folio"]["total"].asLong())
            assertEquals(1_000_000, givenUp(id))
        }

        @Test fun `the voucher share a dropped room lost stays lost when the booking is priced again`() {
            fixedVoucher("FIX", 300_000, minSpend = 3_000_000)
            val created = group("r101", "r102", "r103", voucher = "FIX")
            val id = created["id"].asText()
            val shrunk = keepOnly(created, "r101", "r102")
            assertEquals(1_800_000, shrunk["folio"]["total"].asLong())

            fun shifted(
                booking: JsonNode,
                days: Long,
            ) = call(
                patch("$base/bookings/$id"),
                clerk,
                mapOf(
                    "version" to booking["version"].asLong(),
                    "checkIn" to "${CHECK_IN.plus(Duration.ofDays(days))}",
                    "checkOut" to "${CHECK_OUT.plus(Duration.ofDays(days))}",
                ),
                200,
            )
            // Below the minimum on its own, and the fixed discount does not grow back either.
            val moved = shifted(shrunk, 1)
            assertEquals(1_800_000, moved["folio"]["total"].asLong())
            jdbc.update("update vouchers set min_spend = 0 where id = 'v-fix'")
            val again = shifted(moved, 2)
            assertEquals(1_800_000, again["folio"]["total"].asLong())
            // A second room gives up its own share of the original 300,000.
            assertEquals(900_000, keepOnly(again, "r101")["folio"]["total"].asLong())
            assertEquals(2_000_000, givenUp(id))
        }

        @Test fun `swapping the voucher after a room left prices the new one on what stays`() {
            fixedVoucher("FIX", 300_000, minSpend = 0)
            fixedVoucher("NEW", 150_000, minSpend = 0)
            val created = group("r101", "r102", "r103", voucher = "FIX")
            val id = created["id"].asText()
            val shrunk = keepOnly(created, "r101", "r102")
            val swapped =
                call(patch("$base/bookings/$id"), clerk, mapOf("version" to shrunk["version"].asLong(), "voucherCode" to "NEW"), 200)
            assertEquals(1_850_000, swapped["folio"]["total"].asLong())
            assertEquals(0, givenUp(id))
        }

        @Test fun `reinstating a no-show booking leaves the share of a room cancelled before it lost`() {
            fixedVoucher("FIX", 300_000, minSpend = 0)
            val early = "${START.plus(Duration.ofHours(1))}"
            val created = group("r101", "r102", "r103", voucher = "FIX", checkIn = early)
            val id = created["id"].asText()
            // Three nights a room: 4,500,000 less a third of the voucher's 300,000, and one room gone.
            assertEquals(2_800_000, keepOnly(created, "r101", "r102")["folio"]["total"].asLong())
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            clock.now = START.plus(Duration.ofHours(22))
            relogin()
            val back = call(post("$base/bookings/$id/reinstate"), owner)
            val rooms = back["roomsTotal"].asLong()
            assertEquals(rooms - 300_000 * rooms / (rooms + 1_500_000), back["folio"]["total"].asLong())
            assertEquals(1_500_000, givenUp(id))
        }

        @Test fun `a group without a priced room keeps the money on its first room`() {
            jdbc.update("update room_type_rates set price_day = 0 where room_type_id = 'type-hotel-a'")
            val cancelled = group("r101", "r102")
            val id = cancelled["id"].asText()
            deposit(id, 100_000)
            val after = call(post("$base/bookings/$id/cancel"), clerk, mapOf("reason" to "Guest asked"), 200)
            assertEquals("CANCELLED", after["status"].asText())
            assertEquals(100_000, after["folio"]["total"].asLong())
            assertEquals(listOf(cancelled["rooms"].map { it["id"].asText() }.min()), feeOrigins(id))

            val early = "${START.plus(Duration.ofHours(1))}"
            val missed = group("r101", "r102", checkIn = early)["id"].asText()
            deposit(missed, 100_000)
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            relogin()
            assertEquals("NO_SHOW", call(get("$base/bookings/$missed"), owner)["status"].asText())
            assertEquals(listOf("Phí không đến"), feeDescriptions(missed))
        }

        @Test fun `the deposit target is a suggestion on each room price, gone once the booking ends`() {
            val held = call(post("$base/bookings"), clerk, create(), 201)["id"].asText()
            val detail = call(get("$base/bookings/$held"), clerk)
            val rooms = detail["roomsTotal"].asLong()
            assertEquals((rooms * 25 + 50) / 100, detail["depositTarget"].asLong())
            // A deposit already paid leaves the suggestion as it was: the desk compares it with what was paid.
            deposit(held, 10_000)
            assertEquals((rooms * 25 + 50) / 100, call(get("$base/bookings/$held"), clerk)["depositTarget"].asLong())
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('policy-deposit','hotel-a','booking.deposit','{\"enabled\":true,\"percent\":40}'::jsonb,now(),now())",
            )
            assertEquals((rooms * 40 + 50) / 100, call(get("$base/bookings/$held"), clerk)["depositTarget"].asLong())
            // A hotel that switches deposits off asks for none; what was paid stays paid.
            jdbc.update(
                "update business_policies set value='{\"enabled\":false,\"percent\":40}'::jsonb where id='policy-deposit'",
            )
            assertTrue(call(get("$base/bookings/$held"), clerk)["depositTarget"].isNull)
            call(post("$base/bookings/$held/cancel"), clerk, mapOf("reason" to "x"), 200)
            assertTrue(call(get("$base/bookings/$held"), clerk)["depositTarget"].isNull)
        }

        @Test fun `the list counts the rooms a booking holds or held, never one removed from it`() {
            // B104: a no-show or cancelled booking still lists its rooms; a room removed while the booking went on does not.
            val pair = listOf("r101", "r102").map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }
            val twoRooms = create(status = "CONFIRMED") + ("rooms" to pair)
            val early = twoRooms + ("checkIn" to "${START.plus(Duration.ofHours(1))}")
            val noShow = call(post("$base/bookings"), clerk, early, 201)["id"].asText()
            clock.now = START.plus(Duration.ofHours(20))
            assertEquals(1, markNoShows.execute())
            relogin()

            fun shrunk(): String {
                val created = call(post("$base/bookings"), clerk, twoRooms, 201)
                val kept = created["rooms"].first { it["roomId"].asText() == "r101" }["id"].asText()
                val rooms = listOf(mapOf("bookingRoomId" to kept, "roomId" to "r101"))
                val keep = mapOf("version" to created["version"].asLong(), "rooms" to rooms)
                return call(patch("$base/bookings/${created["id"].asText()}"), clerk, keep)["id"].asText()
            }
            val cancelled = shrunk()
            clock.now = clock.now.plusSeconds(60)
            call(post("$base/bookings/$cancelled/cancel"), clerk, mapOf("reason" to "Guest asked"))
            val confirmed = shrunk()
            val listed =
                call(get("$base/bookings"), viewer)["items"].associate {
                    it["id"].asText() to (it["status"].asText() to it["roomCount"].asInt())
                }
            assertEquals(
                mapOf(noShow to ("NO_SHOW" to 2), cancelled to ("CANCELLED" to 1), confirmed to ("CONFIRMED" to 1)),
                listed,
            )
        }

        @Test fun `the fee waiver is gone from the api`() {
            val id = call(post("$base/bookings"), clerk, create(status = "CONFIRMED"), 201)["id"].asText()
            call(post("$base/bookings/$id/waive-fees"), owner, mapOf("reason" to "Regular guest"), 404)
        }

        @Test fun `lists tape chart and occupancy facts read the accommodation's bookings`() {
            val first = call(post("$base/bookings"), clerk, create(status = "CONFIRMED"), 201)
            call(
                post("$base/bookings"),
                clerk,
                create(room = "r102", guest = null) - "bookerGuestId" +
                    ("booker" to mapOf("fullName" to "Le Minh", "phone" to "0906666666")),
                201,
            )
            clock.now = START.plusSeconds(60)
            val cancelled = call(post("$base/bookings"), clerk, create(room = "r103"), 201)["id"].asText()
            call(post("$base/bookings/$cancelled/cancel"), clerk, mapOf("reason" to "x"), 200)

            val unpriced = call(get("$base/bookings"), viewer)["items"]
            assertEquals(3, unpriced.size())
            assertTrue(unpriced.all { it["roomsTotal"].isNull })
            assertTrue(call(get("$base/bookings"), clerk)["items"].all { it["roomsTotal"].isNumber })
            assertEquals(
                listOf(first["id"].asText(), cancelled),
                call(get("$base/bookings?guestId=guest-hotel-a"), viewer)["items"]
                    .map {
                        it["id"].asText()
                    }.reversed(),
            )
            assertEquals(
                listOf("Le Minh"),
                call(get("$base/bookings").param("q", "le minh"), viewer)["items"].map { it["bookerName"].asText() },
            )
            assertEquals(1, call(get("$base/bookings?status=CANCELLED"), viewer)["items"].size())
            val page = call(get("$base/bookings?size=2"), viewer)
            assertTrue(page["hasNext"].asBoolean())
            assertEquals("size", call(get("$base/bookings?size=101"), viewer, expected = 400)["params"]["field"].asText())
            assertEquals("status", call(get("$base/bookings?status=LOST"), viewer, expected = 400)["params"]["field"].asText())
            assertEquals(0, call(get("$base/bookings?from=2026-10-01&to=2026-10-05"), viewer)["items"].size())

            // R5-20: an out-of-order room carries its period on its lane, open while it lasts.
            jdbc.update(
                "insert into room_out_of_order_periods(id,accommodation_id,room_id,started_at) " +
                    "values ('ooo-r104','hotel-a','r104',?)",
                Timestamp.from(clock.now.minus(Duration.ofDays(1))),
            )
            val chart = call(get("$base/tape-chart"), viewer)
            val blocks = chart["rooms"].associate { it["roomId"].asText() to it["outOfOrder"] }
            assertEquals(1, blocks.getValue("r104").size())
            assertTrue(blocks.getValue("r104")[0].path("to").let { it.isNull || it.isMissingNode })
            assertEquals(0, blocks.getValue("r101").size())
            assertEquals("$TODAY", chart["from"].asText())
            assertEquals("${TODAY.plusDays(13)}", chart["to"].asText())
            val rows = chart["rooms"].associate { it["roomId"].asText() to it["segments"] }
            assertEquals(listOf(first["code"].asText()), rows.getValue("r101").map { it["code"].asText() })
            assertEquals(0, rows.getValue("r103").size())
            assertEquals(0, chart["unassigned"].size())

            val facts = occupancy.execute(OccupancyFactsQuery("hotel-a", TODAY, TODAY.plusDays(3)))
            assertEquals(listOf(0, 1, 1, 0), facts.map { it.roomNightsConfirmed })
            assertEquals(listOf(1, 0, 0, 0), facts.map { it.cancellations })
            assertEquals(first["roomsTotal"].asLong(), facts.sumOf { it.roomRevenueConfirmed })
            val foreign =
                assertThrows(
                    BookingOperationException::class.java,
                ) { occupancy.execute(OccupancyFactsQuery("hotel-a", TODAY, TODAY.plusDays(400))) }
            assertEquals("BOOKING_INVALID_INPUT", foreign.code)
        }

        @Test fun `paid booking previews downgrade and upgrade without moving money and keeps the booking room`() {
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children," +
                    "max_adult,max_children,created_at,updated_at) " +
                    "values ('premium','hotel-a','PREM','Premium',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour," +
                    "price_extra_hour,price_overnight,created_at,updated_at) " +
                    "values ('rate-premium','hotel-a','premium',1000000,200000,100000,600000,now(),now())",
            )
            room("r105", "hotel-a", "105", "READY")
            jdbc.update("update rooms set room_type_id='premium' where id='r105'")
            val created = call(post("$base/bookings"), owner, create(status = "CONFIRMED"), 201)
            val id = created["id"].asText()
            val row = created["rooms"][0]["id"].asText()
            deposit(id, created["folio"]["total"].asLong())
            val upgrade =
                mapOf(
                    "version" to 0,
                    "rooms" to listOf(mapOf("bookingRoomId" to row, "roomTypeId" to "premium", "ratePlan" to "DAY")),
                )
            val chargeCount = count("select count(*) from folio_charges")
            val preview = call(post("$base/bookings/$id/preview-update"), owner, upgrade)
            assertEquals(1000000, preview["currentTotal"].asLong())
            assertEquals(2000000, preview["proposedTotal"].asLong())
            assertEquals(1000000, preview["balance"].asLong())
            assertEquals(chargeCount, count("select count(*) from folio_charges"))
            assertEquals(0, call(get("$base/bookings/$id"), owner)["version"].asLong())
            val saved = call(patch("$base/bookings/$id"), owner, upgrade + ("confirmationToken" to preview["confirmationToken"].asText()))
            assertEquals(row, saved["rooms"].first { it["status"].asText() == "PENDING" }["id"].asText())
            assertEquals(1000000, saved["folio"]["balance"].asLong())
            assertEquals(1, count("select count(*) from payments"))
            // Pay the difference, then downgrade the same row: the folio carries a credit; no refund is posted implicitly.
            call(
                post("/api/billing/accommodations/hotel-a/bookings/$id/payments").header("Idempotency-Key", "topup"),
                owner,
                mapOf("amount" to 1000000, "method" to "CARD"),
                201,
            )
            val downgrade =
                mapOf(
                    "version" to 1,
                    "rooms" to
                        listOf(mapOf("bookingRoomId" to row, "roomTypeId" to "type-hotel-a", "roomId" to "r101", "ratePlan" to "DAY")),
                )
            val lower = call(post("$base/bookings/$id/preview-update"), owner, downgrade)
            assertEquals(-1000000, lower["balance"].asLong())
            val lowered = call(patch("$base/bookings/$id"), owner, downgrade + ("confirmationToken" to lower["confirmationToken"].asText()))
            assertEquals(lower["proposedTotal"].asLong(), lowered["folio"]["total"].asLong())
            assertEquals(-1000000, lowered["folio"]["balance"].asLong())
            assertEquals(2, count("select count(*) from payments"))
            assertEquals(0, count("select count(*) from folio_charges where type = 'CANCELLATION_FEE'"))
        }

        @Test fun `edit preview detects price and payment drift and never writes guest profiles`() {
            val created = call(post("$base/bookings"), owner, create(status = "CONFIRMED"), 201)
            val id = created["id"].asText()
            val row = created["rooms"][0]["id"].asText()
            val edit =
                mapOf(
                    "version" to 0,
                    "bookingForOther" to true,
                    "stayingGuest" to mapOf("fullName" to "Intended Preview", "phone" to "0905555566"),
                    "rooms" to listOf(mapOf("bookingRoomId" to row, "roomTypeId" to "type-hotel-a", "roomId" to "r101")),
                )
            val before = count("select count(*) from guests")
            val preview = call(post("$base/bookings/$id/preview-update"), owner, edit)
            assertEquals(before, count("select count(*) from guests"))
            jdbc.update("update room_type_rates set price_day = 600000 where id = 'rate-hotel-a'")
            val stale = call(patch("$base/bookings/$id"), owner, edit + ("confirmationToken" to preview["confirmationToken"].asText()), 409)
            assertEquals("BOOKING_PRICE_CHANGED", stale["code"].asText())
            assertEquals(before, count("select count(*) from guests"))
            assertEquals(0, call(get("$base/bookings/$id"), owner)["version"].asLong())
            val repriced = call(post("$base/bookings/$id/preview-update"), owner, edit)
            deposit(id, 200000)
            assertEquals(
                "BOOKING_PRICE_CHANGED",
                call(
                    patch("$base/bookings/$id"),
                    owner,
                    edit + ("confirmationToken" to repriced["confirmationToken"].asText()),
                    409,
                )["code"].asText(),
            )
            val finalPreview = call(post("$base/bookings/$id/preview-update"), owner, edit)
            val changed =
                call(
                    patch("$base/bookings/$id"),
                    owner,
                    edit + ("confirmationToken" to finalPreview["confirmationToken"].asText()),
                )
            assertEquals("Intended Preview", changed["stayingGuest"]["fullName"].asText())
            assertEquals(created["booker"]["guestId"].asText(), changed["booker"]["guestId"].asText())
            assertEquals(before + 1, count("select count(*) from guests"))
            val self = call(patch("$base/bookings/$id"), owner, mapOf("version" to 1, "bookingForOther" to false))
            assertEquals(self["booker"]["guestId"].asText(), self["stayingGuest"]["guestId"].asText())
            call(post("$base/bookings/$id/preview-update"), owner, edit, 409)
        }

        @Test fun `edit preview respects permissions and rejects mismatched existing phone without changing shared profile`() {
            val created = call(post("$base/bookings"), owner, create(), 201)
            val id = created["id"].asText()
            call(post("$base/bookings/$id/preview-update"), viewer, mapOf("version" to 0), 403)
            val past =
                call(
                    post("$base/bookings/$id/preview-update"),
                    owner,
                    mapOf("version" to 0, "checkIn" to START.minus(Duration.ofHours(1)).toString()),
                    400,
                )
            assertEquals("checkIn", past["params"]["field"].asText())
            val edit = mapOf("version" to 0, "booker" to mapOf("fullName" to "Different Name", "phone" to "0909999999"))
            val previewError = call(post("$base/bookings/$id/preview-update"), owner, edit, 409)
            assertEquals("GUEST_PROFILE_PHONE_TAKEN", previewError["code"].asText())
            assertEquals("booker.phone", previewError["params"]["field"].asText())
            assertEquals("GUEST_PROFILE_PHONE_TAKEN", call(patch("$base/bookings/$id"), owner, edit, 409)["code"].asText())
            assertEquals(created["booker"], call(get("$base/bookings/$id"), owner)["booker"])
        }

        @Test fun `preview retains service charges and voucher VAT while notes keep frozen charges`() {
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('vat','hotel-a','tax.vat','{\"enabled\":true,\"percent\":10}',now(),now())",
            )
            val created = call(post("$base/bookings"), owner, create(status = "CONFIRMED") + ("voucherCode" to "TEN"), 201)
            val id = created["id"].asText()
            postCharge.execute(
                com.diid.stayflow.billing.application.command.PostChargeCommand(
                    "hotel-a",
                    id,
                    "SERVICE",
                    "SERVICE_ORDER",
                    "order-preview",
                    "Laundry",
                    1,
                    50000,
                    null,
                ),
            )
            val before = call(get("$base/bookings/$id"), owner)
            val serviceLine = jdbc.queryForObject("select id from folio_charges where type = 'SERVICE'", String::class.java)
            val edit = mapOf("version" to 0, "checkOut" to CHECK_OUT.plus(Duration.ofDays(1)).toString())
            val preview = call(post("$base/bookings/$id/preview-update"), owner, edit)
            // 3 x 500k minus 10% voucher plus 50k service, all at 10% VAT.
            assertEquals(1540000, preview["proposedTotal"].asLong())
            assertEquals(140000, preview["vat"].asLong())
            assertEquals(before["folio"], call(get("$base/bookings/$id"), owner)["folio"])
            val saved = call(patch("$base/bookings/$id"), owner, edit + ("confirmationToken" to preview["confirmationToken"].asText()))
            assertEquals(preview["proposedTotal"].asLong(), saved["folio"]["total"].asLong())
            assertEquals(serviceLine, jdbc.queryForObject("select id from folio_charges where type = 'SERVICE'", String::class.java))
            jdbc.update("update room_type_rates set price_day=900000 where id='rate-hotel-a'")
            jdbc.update("update rooms set room_status_id='MAINTENANCE-hotel-a' where id='r101'")
            val note = mapOf("version" to 1, "note" to "Arrives late")
            val notePreview = call(post("$base/bookings/$id/preview-update"), owner, note)
            assertEquals(saved["folio"]["total"].asLong(), notePreview["proposedTotal"].asLong())
            val noted = call(patch("$base/bookings/$id"), owner, note + ("confirmationToken" to notePreview["confirmationToken"].asText()))
            assertEquals(saved["folio"], noted["folio"])
            assertEquals("r101", noted["rooms"][0]["roomId"].asText())
        }

        @Test fun `preview reuses a typed email's profile without phone without mutating it`() {
            val profile =
                call(
                    post("/api/guest/accommodations/hotel-a/guests"),
                    owner,
                    mapOf("fullName" to "Email Only Guest", "email" to "email-only@example.test"),
                    201,
                )
            val created = call(post("$base/bookings"), owner, create(), 201)
            val id = created["id"].asText()
            val before = count("select count(*) from guests")
            val edit =
                mapOf(
                    "version" to 0,
                    "bookingForOther" to true,
                    "stayingGuest" to
                        mapOf(
                            "fullName" to "Email Only Guest",
                            "email" to "email-only@example.test",
                            "phone" to "0906666677",
                        ),
                )
            call(post("$base/bookings/$id/preview-update"), owner, edit)
            assertEquals(before, count("select count(*) from guests"))
            val unchanged = call(get("/api/guest/accommodations/hotel-a/guests/${profile["id"].asText()}"), owner)
            assertTrue(unchanged["phone"] == null || unchanged["phone"].isNull)
            assertEquals(0, call(get("$base/bookings/$id"), owner)["version"].asLong())
        }

        private fun relogin() {
            owner = login("OWNER", "owner-a@example.test", null)
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        private fun create(
            room: String = "r101",
            type: String = "type-hotel-a",
            guest: String? = "guest-hotel-a",
            status: String? = null,
        ): Map<String, Any?> =
            buildMap {
                put("bookerGuestId", guest)
                put("checkIn", "$CHECK_IN")
                put("checkOut", "$CHECK_OUT")
                put("rooms", listOf(mapOf("roomTypeId" to type, "roomId" to room)))
                if (status != null) put("status", status)
            }

        private fun walkIn(
            room: String,
            guest: String = "guest-hotel-a",
        ): Map<String, Any?> = mapOf("bookerGuestId" to guest, "checkOut" to "$CHECK_OUT", "rooms" to listOf(mapOf("roomId" to room)))

        private fun availability(room: String): Boolean =
            call(get("$base/availability?checkIn=$CHECK_IN&checkOut=$CHECK_OUT"), viewer)["items"]
                .first { it["roomId"].asText() == room }["available"]
                .asBoolean()

        private fun actions(bookingId: String) =
            jdbc.queryForList(
                "select action from booking_history where booking_id = ? order by created_at, action",
                String::class.java,
                bookingId,
            )

        private fun feeDescriptions(bookingId: String) =
            jdbc.queryForList(
                "select c.description from folio_charges c join folios f on f.id = c.folio_id " +
                    "where f.booking_id = ? and c.type = 'CANCELLATION_FEE' order by c.created_at, c.id",
                String::class.java,
                bookingId,
            )

        private fun deposit(
            bookingId: String,
            amount: Long,
        ) {
            call(
                post("/api/billing/accommodations/hotel-a/bookings/$bookingId/payments").header("Idempotency-Key", "dep-$bookingId"),
                owner,
                mapOf("amount" to amount, "method" to "CARD"),
                201,
            )
        }

        private fun group(
            vararg rooms: String,
            voucher: String? = null,
            checkIn: String = "$CHECK_IN",
        ): JsonNode {
            val body =
                create(status = "CONFIRMED") +
                    ("checkIn" to checkIn) +
                    ("rooms" to rooms.map { mapOf("roomTypeId" to "type-hotel-a", "roomId" to it) }) +
                    (if (voucher == null) emptyMap() else mapOf("voucherCode" to voucher))
            return call(post("$base/bookings"), clerk, body, 201)
        }

        /** The row of [room] and of the other room of a two-room booking. */
        private fun sides(
            booking: JsonNode,
            room: String,
        ): Pair<String, String> {
            val (own, other) = booking["rooms"].partition { it["roomId"].asText() == room }
            return own.single()["id"].asText() to other.single()["id"].asText()
        }

        private fun keeping(
            booking: JsonNode,
            vararg rooms: String,
        ) = booking["rooms"]
            .filter { it["roomId"].asText() in rooms }
            .map { mapOf("bookingRoomId" to it["id"].asText(), "roomId" to it["roomId"].asText()) }

        private fun keepOnly(
            booking: JsonNode,
            vararg rooms: String,
        ) = call(
            patch("$base/bookings/${booking["id"].asText()}"),
            clerk,
            mapOf("version" to booking["version"].asLong(), "rooms" to keeping(booking, *rooms)),
            200,
        )

        /** Money taken for one room through its folio, as the Console's separate room scope sends it. */
        private fun labelled(
            bookingId: String,
            reservationId: String,
            amount: Long,
        ) {
            val folio = jdbc.queryForObject("select id from folios where booking_id = ?", String::class.java, bookingId)
            call(
                post("/api/billing/accommodations/hotel-a/folios/$folio/payments?reservationId=$reservationId")
                    .header("Idempotency-Key", "label-$reservationId"),
                owner,
                mapOf("amount" to amount, "method" to "CARD"),
                201,
            )
        }

        private fun feeOrigins(bookingId: String) =
            jdbc.queryForList(
                "select c.origin_reservation_id from folio_charges c join folios f on f.id = c.folio_id " +
                    "where f.booking_id = ? and c.type = 'CANCELLATION_FEE'",
                String::class.java,
                bookingId,
            )

        private fun fixedVoucher(
            code: String,
            value: Long,
            minSpend: Long,
        ) {
            jdbc.update(
                "insert into vouchers(id,accommodation_id,code,type,value,min_spend,created_at,updated_at) " +
                    "values (?,'hotel-a',?,'FIXED',?,?,now(),now())",
                "v-${code.lowercase()}",
                code,
                value,
                minSpend,
            )
        }

        private fun givenUp(bookingId: String) =
            jdbc.queryForObject("select given_up_subtotal from voucher_redemptions where booking_id = ?", Long::class.java, bookingId)!!

        private fun usedCount() = count("select used_count from vouchers where id = 'v-ten'")

        private fun count(sql: String) = jdbc.queryForObject(sql, Int::class.java)!!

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
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,'hotel-a',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,'hotel-a',0,now(),now())",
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
            val response = mvc.perform(request.with(bookingCreationKey)).andReturn().response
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
