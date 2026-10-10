package com.diid.stayflow.booking

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.booking.fixture.bookingCreationKey
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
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
import java.nio.file.Files
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

/**
 * One person must be one guest profile through a check-in. A booking already names its guest (the staying guest, else
 * the booker); the desk fills the check-in from it and sends that profile's `guestId` with the person, so checking that
 * same person in never opens a second profile in "Hồ sơ khách". There is no name matching: a person sent without the id
 * (the desk typed someone else) gets a profile the way it always did.
 *
 * A guest who declared on the QR carries no profile id, so the desk asks "is the declarer the booking's guest?" and
 * sends the id only on a yes: "yes" is one profile, "no" is the declaration's own new profile, never a guess by name.
 *
 * Each case prints a `GUESTDUP|` line (profiles before and after the check-in, which profile the booking and the
 * primary `guest_common` row hold) so the outcome is readable without the assertions.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(CheckInGuestProfileDuplicatePostgresIntegrationTest.Adapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class CheckInGuestProfileDuplicatePostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
    ) {
        companion object {
            private val media = Files.createTempDirectory("guestdup-test-media-")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("task.media.root") { media.toString() }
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

            // 2026-09-25 10:00 in Asia/Ho_Chi_Minh.
            private val START = Instant.parse("2026-09-25T03:00:00Z")
            private val CHECK_IN = START.plus(Duration.ofHours(1))
            private val CHECK_OUT = START.plus(Duration.ofDays(1))
            private const val NAME = "Hoàng Quốc Việt"
            private const val PHONE = "0912345678"
            private const val OTHER_PHONE = "0987654321"
            private const val EMAIL = "viet@example.test"
        }

        class Fixed : Clock() {
            override fun instant() = START

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        @TestConfiguration(proxyBeanMethods = false)
        class Adapters {
            @Bean @Primary
            fun guestDupClock() = Fixed()
        }

        private lateinit var owner: String
        private lateinit var clerk: String
        private val base = "/api/booking/accommodations/hotel-a"
        private var documents = 0L

        @BeforeEach fun seed() {
            documents = 0
            jdbc.execute(
                "TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, reservations, requests, " +
                    "rooms, floors, room_statuses, business_policies CASCADE",
            )
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) values (?,?,?,?,true,now(),now())",
                "owner-a",
                "owner-a@example.test",
                LoginIdentityFixture.forEmail(jdbc, "owner-a@example.test", hash),
                "owner-a",
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values ('hotel-a','owner-a','hotel-a','hotel-a','test','active','StayFlow',now(),now())",
            )
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('floor-a','hotel-a','F1','Floor 1',now(),now())",
            )
            for (status in listOf("READY", "OCCUPIED", "DIRTY", "MAINTENANCE")) {
                jdbc.update(
                    "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                    "$status-a",
                    "hotel-a",
                    status,
                    status,
                )
            }
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-a','hotel-a','STD','Standard',1,0,2,1,now(),now())",
            )
            jdbc.update(
                "insert into room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour," +
                    "price_overnight,created_at,updated_at) values ('rate-a','hotel-a','type-a',500000,100000,50000,300000,now(),now())",
            )
            for (room in listOf("101", "102", "103")) {
                jdbc.update(
                    "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                        "values (?,?,?,?,?,?,now(),now())",
                    "r$room",
                    "hotel-a",
                    room,
                    "type-a",
                    "floor-a",
                    "READY-a",
                )
            }
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) values " +
                    "('policy-stay','hotel-a','stay.check_in_out',cast(? as jsonb),now(),now())",
                "{\"checkIn\":\"10:00\",\"checkOut\":\"10:00\"}",
            )
            staff(
                "clerk",
                listOf(
                    "booking.booking.read",
                    "booking.booking.create",
                    "booking.booking.update",
                    "booking.stay.check_in",
                    "booking.stay.check_out",
                    "reservation.qr.generate",
                ),
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            clerk = login("STAFF", "clerk@example.test", "hotel-a")
        }

        // ---- 1..9: the booking names its guest, the desk then checks that guest in -------------------------------------

        @Test fun `case 1 booking has the name only and check-in types the same name with a phone`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            assertEquals(null, phoneHash(booking), "the booking made a profile without a phone")
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson("case1 name-only booking, check-in name+phone", Seen.of(this, booking))
            assertEquals(PHONE, profile(Seen.of(this, booking).booker!!)["phone"].asText(), "the empty profile takes the typed phone")
        }

        @Test fun `case 2 booking has the name only and check-in types the same name without phone or email`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME)), booked = true)
            before.expectSamePerson("case2 name-only booking, check-in name only", Seen.of(this, booking))
        }

        @Test fun `case 3 booking has name and phone and check-in types the same name and phone`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson("case3 name+phone booking, check-in same name+phone", Seen.of(this, booking))
        }

        @Test fun `case 4 booking has name and phone and check-in types the same name with a different phone`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            val held = phoneHash(booking)
            checkIn(booking, listOf(person(NAME, phone = OTHER_PHONE)), booked = true)
            before.expectSamePerson("case4 name+phone booking, check-in same name + DIFFERENT phone", Seen.of(this, booking))
            // The profile keeps the phone it already holds; this stay keeps the one that was typed.
            assertEquals(held, phoneHash(booking), "the profile keeps its own phone")
            assertEquals(OTHER_PHONE, stayPhone(booking), "the stay keeps what was typed")
        }

        @Test fun `case 5 booking has name and email and check-in types the same name with a phone only`() {
            val booking = booking(booker(NAME, email = EMAIL))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson("case5 name+email booking, check-in name+phone", Seen.of(this, booking))
        }

        @Test fun `case 6a the check-in name differs only by letter case`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME.uppercase(), phone = PHONE)))
            before.expectSamePerson("case6a booking name+phone, check-in UPPERCASE same phone", Seen.of(this, booking))
        }

        @Test fun `case 6b the check-in name differs only by spacing`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person("  Hoàng   Quốc  Việt ", phone = PHONE)))
            before.expectSamePerson("case6b booking name+phone, check-in extra spaces same phone", Seen.of(this, booking))
        }

        @Test fun `case 6c the check-in name drops the diacritics`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person("Hoang Quoc Viet", phone = PHONE)))
            // Business point, not asserted: is an unaccented spelling of the same phone the same person?
            Seen.of(this, booking).print("case6c booking name+phone, check-in WITHOUT diacritics same phone", before)
        }

        @Test fun `case 7a booking for someone else and check-in types the staying guest by name with a phone`() {
            val booking = booking(booker("Trần Thị Người Đặt", phone = OTHER_PHONE), staying = booker(NAME))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson(
                "case7a booking_for_other, staying guest name-only, check-in staying guest name+phone",
                Seen.of(this, booking),
                expected = "staying",
            )
        }

        @Test fun `case 7b booking for someone else and check-in types the staying guest with the same name and phone`() {
            val booking = booking(booker("Trần Thị Người Đặt", phone = OTHER_PHONE), staying = booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson(
                "case7b booking_for_other, staying guest name+phone, check-in same",
                Seen.of(this, booking),
                expected = "staying",
            )
        }

        @Test fun `case 7c booking for someone else and check-in types the booker as the occupant`() {
            val booking = booking(booker(NAME, phone = PHONE), staying = booker("Trần Thị Người Ở"))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)))
            // Business point, not asserted: the booker is typed as the occupant although the booking names another guest.
            Seen.of(this, booking).print("case7c booking_for_other, check-in types the BOOKER as the occupant", before)
        }

        @Test fun `case 8a declared group person with the booker's name and phone`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first)
            before.expectSamePerson("case8a declared person name+phone, booking name+phone", Seen.of(this, booking))
        }

        @Test fun `case 9a two rooms of one booking checked in with the same representative name and phone`() {
            val booking = booking(booker(NAME), rooms = listOf("r101", "r102"))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), room = "r101", booked = true)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), room = "r102", booked = true)
            before.expectSamePerson(
                "case9a two rooms, same representative name+phone typed twice, booking name-only",
                Seen.of(this, booking),
            )
        }

        @Test fun `case 9b two rooms of one booking checked in with the same representative name only`() {
            val booking = booking(booker(NAME), rooms = listOf("r101", "r102"))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME)), room = "r101", booked = true)
            checkIn(booking, listOf(person(NAME)), room = "r102", booked = true)
            before.expectSamePerson("case9b two rooms, same representative name typed twice, booking name-only", Seen.of(this, booking))
        }

        // ---- the id the desk sends is checked ----------------------------------------------------------------------------

        @Test fun `a guest id that is not the booking's own is refused and nothing is written`() {
            val booking = booking(booker(NAME))
            val other = booking(booker("Trần Văn Khác"), room = "r102")
            val foreign = Seen.of(this, other).booker!!
            val before = Seen.profiles(this)
            for (id in listOf(foreign, UUID.randomUUID().toString())) {
                val refused = checkIn(booking, listOf(person(NAME)), booked = false, extra = mapOf("guestId" to id), expected = 400)
                assertEquals("people[0].guestId", refused["params"]["field"].asText(), "the refusal names the field")
            }
            assertEquals(before, Seen.profiles(this), "a refused check-in opens no profile")
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_common where booking_id = ?", Int::class.java, booking))
        }

        @Test fun `a declared person the desk names as the booking's guest is that profile, a foreign profile is refused`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE))
            val refused =
                checkIn(
                    booking,
                    listOf(mapOf("identityId" to group.second[0])),
                    group.first,
                    extra = mapOf("guestId" to "not-a-guest-of-this-booking"),
                    expected = 400,
                )
            assertEquals("people[0].guestId", refused["params"]["field"].asText())
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first, booked = true)
            before.expectSamePerson("a declared person named as the booking's guest by the desk", Seen.of(this, booking))
        }

        // ---- the desk answers "is the declarer the booking's guest?" for a QR check-in -----------------------------------

        @Test fun `declared representative answered yes is the booking's profile and opens no second one`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first, booked = true)
            before.expectSamePerson("QR declarer answered yes", Seen.of(this, booking))
            assertEquals(
                listOf(before.booker),
                jdbc.queryForList(
                    "select guest_id from guest_common where booking_id = ? and purged_at is null",
                    String::class.java,
                    booking,
                ),
                "the declared identity is linked to the booking's profile",
            )
        }

        @Test fun `declared representative answered no opens the declaration's own profile and leaves the booking's alone`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first)
            val after = Seen.of(this, booking)
            after.print("QR declarer answered no", before)
            assertEquals(before.profiles.size + 1, after.profiles.size, "the declaration gets a profile of its own")
            assertEquals(before.booker, after.booker, "the booking keeps its profile")
            val primary = after.primary.single()
            assertEquals(false, primary == before.booker, "the stay's primary person is not the booking's profile")
            assertEquals(false, primary == null, "the stay's primary person has a profile")
        }

        @Test fun `answered yes for a booking made for someone else is the staying guest, not the booker`() {
            val booking = booking(booker("Trần Thị Người Đặt", phone = OTHER_PHONE), staying = booker(NAME))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first, booked = true)
            before.expectSamePerson("QR declarer answered yes, booking for someone else", Seen.of(this, booking), expected = "staying")
        }

        @Test fun `answered yes keeps what the profile holds and only fills a nationality it lacks`() {
            val booking = booking(booker(NAME, phone = PHONE))
            val guestId = Seen.of(this, booking).booker!!
            jdbc.update("update guests set nationality = 'US' where id = ?", guestId)
            val group = group(person(NAME, phone = OTHER_PHONE, email = EMAIL))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first, booked = true)
            val held = profile(guestId)
            assertEquals(PHONE, held["phone"].asText(), "the profile keeps its own phone")
            assertEquals(true, held.path("email").let { it.isNull || it.isMissingNode }, "the declared email is not copied to the profile")
            assertEquals("US", held["nationality"].asText(), "a nationality the profile holds is kept")
            assertEquals(OTHER_PHONE, stayPhone(booking), "the stay keeps what the guest declared")
        }

        @Test fun `answered yes gives a profile without nationality the declared one`() {
            val booking = booking(booker(NAME))
            val guestId = Seen.of(this, booking).booker!!
            val group = group(person(NAME))
            checkIn(booking, listOf(mapOf("identityId" to group.second[0])), group.first, booked = true)
            assertEquals("VN", profile(guestId)["nationality"].asText())
        }

        @Test fun `the representative named as the booking's guest is that profile even when a member is listed first`() {
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            val group = group(person(NAME, phone = PHONE), listOf(person("Trần Văn Bình")))
            val (representative, member) = group.second
            checkIn(
                booking,
                listOf(mapOf("identityId" to member), mapOf("identityId" to representative, "guestId" to before.booker)),
                group.first,
            )
            val after = Seen.of(this, booking)
            assertEquals(before.profiles.size + 1, after.profiles.size, "only the primary person without a profile opens one")
            assertEquals(
                listOf(before.booker),
                jdbc.queryForList(
                    "select guest_id from guest_common where booking_id = ? and checkin_group_id is not null and role = 'REPRESENTATIVE' " +
                        "and purged_at is null",
                    String::class.java,
                    booking,
                ),
                "the declared representative holds the booking's profile",
            )
        }

        @Test fun `a desk walk-in reservation has no booking and does not accept a guest id`() {
            val refused =
                call(
                    post("$base/reservations/walk-in").header("Idempotency-Key", "walk-${UUID.randomUUID()}"),
                    clerk,
                    mapOf(
                        "roomId" to "r103",
                        "checkOut" to CHECK_OUT.toString(),
                        "people" to listOf(person(NAME) + ("guestId" to UUID.randomUUID().toString())),
                    ),
                    400,
                )
            println("GUESTDUP|walk-in reservation with guestId refused|${refused["code"]}")
        }

        @Test fun `a typed phone that another profile already holds stays on the stay only`() {
            val holder = booking(booker("Trần Thị Chủ Số", phone = PHONE), room = "r102")
            val booking = booking(booker(NAME))
            val before = Seen.of(this, booking)
            checkIn(booking, listOf(person(NAME, phone = PHONE)), booked = true)
            before.expectSamePerson("phone held by another profile, booking name-only", Seen.of(this, booking))
            assertEquals(null, phoneHash(booking), "the booking's profile stays without a phone another profile holds")
            assertEquals(PHONE, stayPhone(booking), "the stay keeps what was typed")
            assertEquals(
                phoneHash(holder),
                jdbc.queryForObject(
                    "select phone_hash from guests where accommodation_id = 'hotel-a' and phone_hash is not null",
                    String::class.java,
                ),
            )
        }

        // ---- walk-in, for comparison ---------------------------------------------------------------------------------

        @Test fun `walk-in a desk reservation without a booking creates exactly one profile`() {
            val baseline = Seen.profiles(this)
            call(
                post("$base/reservations/walk-in").header("Idempotency-Key", "walk-${UUID.randomUUID()}"),
                clerk,
                mapOf("roomId" to "r103", "checkOut" to CHECK_OUT.toString(), "people" to listOf(person(NAME, phone = PHONE))),
                201,
            )
            val after = Seen.profiles(this)
            println("GUESTDUP|walk-in reservations/walk-in name+phone|profiles before=${baseline.size} after=${after.size}")
            assertEquals(baseline.size + 1, after.size, "a walk-in reservation opens one profile for the typed person")
        }

        @Test fun `walk-in b the declared person who is the booker is one profile`() {
            val group = group(person(NAME, phone = PHONE))
            val baseline = Seen.profiles(this)
            val received = receiveWalkIn(group, bookerIdentityId = group.second[0], expected = 201)
            val after = Seen.profiles(this)
            println(
                "GUESTDUP|walk-in bookings/walk-in/check-in booker named as the declared person|profiles before=${baseline.size} after=${after.size}",
            )
            assertEquals(baseline.size + 1, after.size, "walk-in: the booker and the declared person they are must be one profile")
            assertEquals(
                listOf(received["booker"]["guestId"].asText()),
                Seen.of(this, received["id"].asText()).primary.distinct(),
                "the primary stay person holds the booker's profile",
            )
        }

        @Test fun `walk-in b a booker named as a person who is not received is refused`() {
            val group = group(person(NAME, phone = PHONE))
            val refused = receiveWalkIn(group, bookerIdentityId = "not-received", expected = 400)
            assertEquals("bookerIdentityId", refused["params"]["field"].asText())
        }

        private fun receiveWalkIn(
            group: Pair<String, List<String>>,
            bookerIdentityId: String,
            expected: Int,
        ): JsonNode =
            call(
                post("$base/bookings/walk-in/check-in"),
                clerk,
                mapOf(
                    "booker" to mapOf("fullName" to NAME, "phone" to PHONE),
                    "checkOut" to "$CHECK_OUT",
                    "checkinGroupCode" to group.first,
                    "applyEarlySurcharge" to true,
                    "bookerIdentityId" to bookerIdentityId,
                    "rooms" to listOf(mapOf("roomId" to "r103", "people" to listOf(mapOf("identityId" to group.second[0])))),
                ),
                expected,
            )

        // ---- plumbing --------------------------------------------------------------------------------------------------

        /** What the database holds for one booking: profiles of the hotel (fixture-free), booking guests and stay people. */
        private class Seen(
            val profiles: List<Pair<String, String>>,
            val booker: String?,
            val staying: String?,
            val common: List<String>,
            val primary: List<String?>,
        ) {
            fun line() =
                "profiles=${profiles.size}${profiles.map { it.second }}|booker=${code(booker)}|staying=${code(staying)}|" +
                    "common=$common|primary=${primary.map(::code)}"

            private fun code(id: String?) = profiles.firstOrNull { it.first == id }?.second ?: id

            fun print(
                label: String,
                before: Seen,
            ) = println("GUESTDUP|$label|before: ${before.line()}|AFTER: ${line()}")

            /** The person was one guest profile before the check-in: after it there are no more profiles, and the stay holds it. */
            fun expectSamePerson(
                label: String,
                after: Seen,
                expected: String = "booker",
            ) {
                after.print(label, this)
                val holder = if (expected == "staying") staying ?: booker else booker
                val extra = after.profiles.size - profiles.size
                assertEquals(
                    profiles.size,
                    after.profiles.size,
                    "$label: the check-in opened $extra extra guest profile(s); " +
                        "profiles before=${profiles.map { it.second }} after=${after.profiles.map { it.second }}",
                )
                assertEquals(
                    listOf(holder),
                    after.primary.distinct(),
                    "$label: the primary stay person must hold the booking's own profile ($expected)",
                )
            }

            companion object {
                fun profiles(test: CheckInGuestProfileDuplicatePostgresIntegrationTest) =
                    test.jdbc
                        .queryForList("select id, code from guests where accommodation_id = 'hotel-a' order by created_at, code")
                        .map { it["id"] as String to it["code"] as String }

                fun of(
                    test: CheckInGuestProfileDuplicatePostgresIntegrationTest,
                    bookingId: String,
                ): Seen {
                    val header = test.jdbc.queryForMap("select booker_guest_id, staying_guest_id from bookings where id = ?", bookingId)
                    val common =
                        test.jdbc.queryForList(
                            "select guest_id, is_primary, reservation_id from guest_common where booking_id = ? and purged_at is null order by created_at, id",
                            bookingId,
                        )
                    val codes = profiles(test)

                    fun code(id: Any?) = codes.firstOrNull { it.first == id }?.second ?: "$id"
                    return Seen(
                        codes,
                        header["booker_guest_id"] as String?,
                        header["staying_guest_id"] as String?,
                        common.map { "${if (it["is_primary"] == true) "P" else "-"}${code(it["guest_id"])}" },
                        common.filter { it["is_primary"] == true }.map { it["guest_id"] as String? },
                    )
                }
            }
        }

        private fun booker(
            name: String,
            phone: String? = null,
            email: String? = null,
        ): Map<String, Any?> = mapOf("fullName" to name) + listOfNotNull(phone?.let { "phone" to it }, email?.let { "email" to it })

        private fun booking(
            booker: Map<String, Any?>,
            staying: Map<String, Any?>? = null,
            rooms: List<String> = listOf("r101"),
            room: String? = null,
        ): String =
            call(
                post("$base/bookings"),
                clerk,
                mapOf(
                    "booker" to booker,
                    "checkIn" to "$CHECK_IN",
                    "checkOut" to "$CHECK_OUT",
                    "rooms" to (room?.let { listOf(it) } ?: rooms).map { mapOf("roomTypeId" to "type-a", "roomId" to it) },
                    "status" to "CONFIRMED",
                ) + (staying?.let { mapOf("bookingForOther" to true, "stayingGuest" to it) } ?: emptyMap()),
                201,
            )["id"].asText()

        private fun checkIn(
            bookingId: String,
            people: List<Map<String, Any?>>,
            code: String? = null,
            room: String = "r101",
            booked: Boolean = false,
            extra: Map<String, Any?> = emptyMap(),
            expected: Int = 200,
        ): JsonNode {
            val detail = call(get("$base/bookings/$bookingId"), owner)
            val row = detail["rooms"].first { it["roomId"].asText() == room }["id"].asText()
            // The desk fills the person from the booking and carries its profile id: the staying guest, else the booker.
            val bookingGuest = detail["stayingGuest"]?.takeUnless { it.isNull } ?: detail["booker"]
            val withId = if (booked) mapOf("guestId" to bookingGuest["guestId"].asText()) else extra
            val sent = listOf(people.first() + withId) + people.drop(1)
            return call(
                post("$base/bookings/$bookingId/rooms/$row/check-in"),
                clerk,
                mapOf("people" to sent) + (code?.let { mapOf("checkinGroupCode" to it) } ?: emptyMap()),
                expected,
            )
        }

        private fun profile(guestId: String): JsonNode = call(get("/api/guest/accommodations/hotel-a/guests/$guestId"), owner)

        private fun phoneHash(bookingId: String): String? =
            jdbc.queryForObject(
                "select g.phone_hash from guests g join bookings b on b.booker_guest_id = g.id where b.id = ?",
                String::class.java,
                bookingId,
            )

        /** The phone the stay's primary person was registered with (the staff identity view, which is audited). */
        private fun stayPhone(bookingId: String): String? {
            val primary = call(get("$base/bookings/$bookingId"), owner)["rooms"][0]["occupants"].first { it["isPrimary"].asBoolean() }
            return call(get("/api/guest/accommodations/hotel-a/identities/${primary["id"].asText()}"), owner)["person"]["phone"]?.asText()
        }

        private fun person(
            name: String,
            phone: String? = null,
            email: String? = null,
            document: String? = null,
        ): Map<String, Any?> =
            mapOf(
                "fullName" to name,
                "dateOfBirth" to "1990-01-02",
                "documentNumber" to (document ?: "0123456${(++documents).toString().padStart(5, '0')}"),
                "nationality" to "VN",
                "gender" to "male",
                "address" to "12 Tran Phu, Da Nang",
                "ageGroup" to "ADULT",
            ) + listOfNotNull(phone?.let { "phone" to it }, email?.let { "email" to it })

        /** A submitted PWA group with [representative] first; returns its code and the representative's identity id. */
        private fun group(
            representative: Map<String, Any?>,
            members: List<Map<String, Any?>> = emptyList(),
        ): Pair<String, List<String>> {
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
                        "members" to members.map { it - "ageGroup" },
                    ),
                    201,
                )
            val token = created["groupToken"].asText()
            val people = call(get("$public/me").header("X-Group-Token", token), null)["people"]
            return created["code"].asText() to people.map { it["id"].asText() }
        }

        private fun staff(
            id: String,
            permissions: List<String>,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,?,?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                "hotel-a",
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,?,?,now(),now())",
                id,
                "hotel-a",
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,?,0,now(),now())",
                id,
                "hotel-a",
            )
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,?,?)",
                    id,
                    "hotel-a",
                    permission,
                )
            }
        }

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
