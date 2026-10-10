package com.diid.stayflow.property

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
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
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
@AutoConfigureMockMvc
@Import(PropertyPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class PropertyPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val activity: TestActivity,
        private val pmsMode: ReadAccommodationPmsModeUseCase,
        private val roomFacts: ReadRoomAvailabilityFactsUseCase,
        private val roomTypeFacts: ReadRoomTypeFactsUseCase,
        private val accommodationContext: ReadAccommodationContextUseCase,
        private val transactions: PlatformTransactionManager,
        private val roomRepository: RoomRepository,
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
        }

        class TestClock : Clock() {
            var now = Instant.parse("2026-09-06T12:00:00Z")

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        class TestEmail : VerificationEmail {
            val codes = CopyOnWriteArrayList<String>()

            override fun send(
                email: String,
                name: String?,
                purpose: ChallengePurpose,
                code: String,
                expiresAt: Instant,
            ) {
                codes += code
            }
        }

        class TestActivity(
            private val delegate: PropertyStaffActivity,
        ) : PropertyStaffActivity {
            var fail = false

            override fun append(
                actor: PropertyActor,
                accommodationId: String,
                action: String,
                targetType: String,
                targetId: String,
                occurredAt: Instant,
                details: Map<String, String>,
            ) {
                if (fail) throw PropertyFailure("STAFF_ACTIVITY_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Simulated activity failure")
                delegate.append(actor, accommodationId, action, targetType, targetId, occurredAt, details)
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun propertyTestClock() = TestClock()

            @Bean @Primary
            fun propertyTestEmail() = TestEmail()

            @Bean @Primary
            fun propertyTestActivity(
                @Qualifier("propertyStaffActivity") delegate: PropertyStaffActivity,
            ) = TestActivity(delegate)
        }

        private lateinit var owner: String
        private lateinit var staff: String
        private val base = "/api/property/accommodations/hotel-a"

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            mail.codes.clear()
            activity.fail = false
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf(
                "owner-a",
                "owner-b",
            )) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                        "updated_at) values (?,?,?, ?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
            }
            for ((id, ownerId) in listOf(
                "hotel-a" to "owner-a",
                "hotel-b" to "owner-b",
            )) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?, 'test','active','EXTERNAL',now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                )
            }
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes," +
                    "permission_codes,created_at,updated_at) values ('staff','hotel-a'," +
                    "'staff@example.test','Staff',true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                    "created_at,updated_at) values (?,'hotel-a',?,now(),now())",
                "staff",
                LoginIdentityFixture.forStaff(jdbc, "staff", hash),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                    "updated_at) values ('staff','hotel-a',0,now(),now())",
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                    "permission_code) select 'staff','hotel-a',code from authorization_permissions where " +
                    "staff_assignable=true",
            )
            for ((scope, suffix) in listOf("hotel-a" to "a", "hotel-b" to "b")) {
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values (?,?, 'F','Floor',now(),now())",
                    "floor-$suffix",
                    scope,
                )
                jdbc.update(
                    "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                        "values (?,?,'READY','Status',now(),now())",
                    "status-$suffix",
                    scope,
                )
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult," +
                        "standard_children,max_adult,max_children,created_at,updated_at) values (?,?,'T'," +
                        "'Type',1,0,2,0,now(),now())",
                    "type-$suffix",
                    scope,
                )
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            staff = login("STAFF", "staff@example.test", "hotel-a")
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            // A returning user signs in again only after the previous code's resend cooldown.
            clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.codes.last()))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }

        private fun verification(
            path: String,
            token: String = owner,
        ): Map<String, String> {
            val id = call(post(path), token)["challengeId"].asText()
            return mapOf("challengeId" to id, "code" to mail.codes.last())
        }

        private fun room(
            code: String = "R",
            floorId: String = "floor-a",
        ) = mapOf(
            "code" to code,
            "name" to "Room",
            "floorId" to floorId,
            "roomTypeId" to "type-a",
            "roomStatusId" to "status-a",
        )

        @Test fun `hotel manager reads the real Owner status and ordinary Staff cannot read the contact`() {
            call(get("$base/owner"), staff, expected = 403)
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','manager')")
            val active = call(get("$base/owner"), staff)
            assertTrue(active["active"].asBoolean())
            assertEquals("owner-a@example.test", active["email"].asText())
            jdbc.update("update accommodation_owner set is_active=false where id='owner-a'")
            val inactive = call(get("$base/owner"), staff)
            assertFalse(inactive["active"].asBoolean())
            call(get("/api/property/accommodations/hotel-b/owner"), staff, expected = 404)
        }

        @Test fun `staff catalog activity retains scope and shift while owner writes do not create staff activity`() {
            val created = call(post("$base/rooms"), staff, room("STAFF-ROOM"), expected = 201)
            val entry = jdbc.queryForMap("select * from staff_activities where action='property.room.create'")
            assertEquals("staff", entry["staff_id"])
            assertEquals("hotel-a", entry["accommodation_id"])
            assertEquals("ROOM", entry["target_type"])
            assertEquals(created["id"].asText(), entry["target_id"])
            assertNotNull(entry["shift_id"])
            call(post("$base/floors"), owner, mapOf("code" to "OWNER-FLOOR", "name" to "Owner floor"), expected = 201)
            assertEquals(1, jdbc.queryForObject("select count(*) from staff_activities where action like 'property.%'", Int::class.java))
        }

        @Test fun `activity failure rolls successful staff resource mutation back`() {
            activity.fail = true
            call(post("$base/floors"), staff, mapOf("code" to "ROLLBACK", "name" to "Rollback floor"), expected = 503)
            assertEquals(0, jdbc.queryForObject("select count(*) from floors where code='ROLLBACK'", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from staff_activities where action like 'property.%'", Int::class.java))
        }

        @Test fun `room status HTTP writes accept four codes and reject other codes without mutation`() {
            for (code in listOf("OCCUPIED", "DIRTY", "MAINTENANCE")) {
                val details = mapOf("code" to code, "name" to code)
                val created = call(post("$base/room-statuses"), body = details, expected = 201)
                assertEquals(code, call(put("$base/room-statuses/${created["id"].asText()}"), body = details)["code"].asText())
            }
            for (code in listOf("CLEANING", "UNKNOWN", "ready", " READY")) {
                val details = mapOf("code" to code, "name" to "Invalid")
                call(post("$base/room-statuses"), body = details, expected = 400)
                call(put("$base/room-statuses/status-a"), body = details, expected = 400)
            }
            assertEquals("READY", jdbc.queryForObject("select code from room_statuses where id='status-a'", String::class.java))
            assertEquals(4, jdbc.queryForObject("select count(*) from room_statuses where accommodation_id='hotel-a'", Int::class.java))
        }

        @Test fun `typed catalog CRUD validates capacity scope unique codes and active references`() {
            val floor = call(post("$base/floors"), body = mapOf("code" to "F2", "name" to "Second", "sortOrder" to 2), expected = 201)
            call(put("$base/floors/${floor["id"].asText()}"), body = mapOf("code" to "F2", "name" to "Renamed"))
            assertEquals("Renamed", call(get("$base/floors/${floor["id"].asText()}"))["name"].asText())
            call(post("$base/floors"), body = mapOf("code" to "F2", "name" to "Duplicate"), expected = 409)
            call(
                post("$base/room-types"),
                body =
                    mapOf(
                        "code" to "INVALID",
                        "name" to "Type",
                        "standardAdult" to 3,
                        "standardChildren" to 0,
                        "maxAdult" to 2,
                        "maxChildren" to 0,
                    ),
                expected = 400,
            )
            call(post("$base/rooms"), body = room(floorId = "floor-b"), expected = 404)
            jdbc.update("update floors set is_active=false where id='floor-a'")
            call(post("$base/rooms"), body = room(), expected = 409)
            jdbc.update("update floors set is_active=true where id='floor-a'")
            val created = call(post("$base/rooms"), body = room(), expected = 201)
            assertEquals("floor-a", created["floorId"].asText())
            call(delete("$base/floors/floor-a"), expected = 409)
            call(delete("$base/room-types/type-a"), expected = 409)
            call(delete("$base/room-statuses/status-a"), expected = 409)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java),
            )
        }

        @Test fun `unused floors types and statuses support typed updates and verified deactivation`() {
            val examples =
                listOf(
                    "floors" to mapOf("code" to "UNUSED-F", "name" to "Unused", "sortOrder" to 4),
                    "room-types" to
                        mapOf(
                            "code" to "UNUSED-T",
                            "name" to "Unused",
                            "standardAdult" to 1,
                            "standardChildren" to 1,
                            "maxAdult" to 3,
                            "maxChildren" to 2,
                        ),
                    "room-statuses" to mapOf("code" to "DIRTY", "name" to "Unused", "description" to "Free description", "sortOrder" to 2),
                )
            for ((path, details) in examples) {
                val id = call(post("$base/$path"), body = details, expected = 201)["id"].asText()
                call(put("$base/$path/$id"), body = details + ("name" to "Updated"))
                assertEquals("Updated", call(get("$base/$path/$id"))["name"].asText())
                clock.now = clock.now.plusSeconds(61)
                val proof = emptyMap<String, String>()
                assertFalse(call(delete("$base/$path/$id"), body = proof)["isActive"].asBoolean())
                call(put("$base/$path/$id"), body = details, expected = 409)
                call(post("$base/$path"), body = details, expected = 409)
            }
        }

        @Test fun `room capacity history preserves transitions noops and tenant scope`() {
            val createdAt = clock.now
            val id = call(post("$base/rooms"), body = room(), expected = 201)["id"].asText()
            val tx = TransactionTemplate(transactions)
            tx.executeWithoutResult {
                val initial = requireNotNull(roomRepository.find("hotel-a", id, true))
                roomRepository.save(initial)
                val off = initial.deactivate(createdAt.plusSeconds(60))
                roomRepository.save(off)
                roomRepository.save(off)
                // Same-instant reactivation is valid; intervals remain half-open and do not duplicate.
                roomRepository.save(off.activate(createdAt.plusSeconds(60)))
            }
            tx.executeWithoutResult {
                val history = requireNotNull(roomRepository.capacityHistory("hotel-a")[id])
                assertEquals(createdAt, history.knownFrom)
                assertEquals(2, history.periods.size)
                assertEquals(createdAt, history.periods.first().startedAt)
                assertEquals(createdAt.plusSeconds(60), history.periods.first().endedAt)
                assertEquals(createdAt.plusSeconds(60), history.periods.last().startedAt)
                assertNull(history.periods.last().endedAt)
                assertFalse(roomRepository.capacityHistory("hotel-b").containsKey(id))
            }
        }

        @Test fun `room reservation blocks direct soft deletion and inactive code stays reserved`() {
            val id = call(post("$base/rooms"), body = room(), expected = 201)["id"].asText()
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR','stay', id, ?, accommodation_id, 'TEST0001' from rooms where id=?",
                java.sql.Timestamp.from(clock.now.plusSeconds(100)),
                id,
            )
            call(delete("$base/rooms/$id"), expected = 409)
            jdbc.update("update reservations set expires_at=? where id='stay'", java.sql.Timestamp.from(clock.now))
            val codes = mail.codes.size
            val deleted = call(delete("$base/rooms/$id"))
            assertFalse(deleted["isActive"].asBoolean())
            assertTrue(call(get("$base/rooms"))["items"].isEmpty)
            assertEquals(1, call(get("$base/rooms").param("active", "false"))["items"].size())
            call(delete("$base/rooms/$id"), expected = 409)
            call(post("$base/rooms"), body = room(), expected = 409)
            assertEquals(codes, mail.codes.size)
        }

        @Test fun `live booking rows keep their room and its type's capacity from deactivation and type change`() {
            val first = call(post("$base/rooms"), body = room("R1"), expected = 201)["id"].asText()
            val second = call(post("$base/rooms"), body = room("R2"), expected = 201)["id"].asText()
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                    "created_at,updated_at) values ('type-a2','hotel-a','T2','Type 2',1,0,2,0,now(),now())",
            )
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-a", "hotel-a", "G-1", "Nguyen Van A")
            val day = java.time.Duration.ofDays(1)
            val arrival = clock.now.plus(day.multipliedBy(2))

            fun booking(
                id: String,
                status: String,
                checkIn: Instant,
                checkOut: Instant,
            ) = jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values (?,'hotel-a',?,'guest-a','DIRECT',?,?,?,?," +
                    "'OWNER','owner-a',now(),now())",
                id,
                "BK-$id",
                status,
                java.sql.Timestamp.from(checkIn),
                java.sql.Timestamp.from(checkOut),
                if (status == "CHECKED_IN") java.sql.Timestamp.from(checkIn) else null,
            )

            fun row(
                id: String,
                bookingId: String,
                roomId: String?,
                status: String = "PENDING",
            ) = jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_type_id,room_id,code,status,checked_in_at," +
                    "starts_at,expires_at) select 'BOOKING',?,'hotel-a',b.id,'type-a',?,?,?,?,b.check_in_at,b.check_out_at from bookings b where b.id = ?",
                id,
                roomId,
                if (status == "IN_HOUSE") "STAY0001" else null,
                status,
                if (status == "IN_HOUSE") java.sql.Timestamp.from(clock.now.minus(day.multipliedBy(3))) else null,
                bookingId,
            )

            fun refusal(roomId: String) =
                listOf(
                    call(delete("$base/rooms/$roomId"), expected = 409),
                    call(
                        put("$base/rooms/$roomId"),
                        body =
                            room(
                                if (roomId ==
                                    first
                                ) {
                                    "R1"
                                } else {
                                    "R2"
                                },
                            ) + ("roomTypeId" to "type-a2"),
                        expected = 409,
                    ),
                )

            // A pending row assigned to the room holds it, though Guest QR has no stay on it yet.
            booking("future", "CONFIRMED", arrival, arrival.plus(day))
            row("future-1", "future", first)
            for (refused in refusal(first)) assertEquals("PROPERTY_ROOM_HAS_RESERVATION", refused["code"].asText())
            // The other room may still leave: the type keeps one room for the one row.
            jdbc.update("update reservations set room_id = null where id = 'future-1'")
            assertEquals(
                "type-a2",
                call(put("$base/rooms/$second"), body = room("R2") + ("roomTypeId" to "type-a2"))["roomTypeId"].asText(),
            )
            call(put("$base/rooms/$second"), body = room("R2"))
            // Two unassigned rows of the type need both rooms on the arrival date.
            row("future-2", "future", null)
            for (refused in refusal(second)) {
                assertEquals("PROPERTY_ROOM_TYPE_OVERBOOKED", refused["code"].asText())
                assertEquals("type-a", refused["params"]["roomTypeId"].asText())
                assertEquals(arrival.toString(), refused["params"]["from"].asText())
            }
            assertEquals("type-a", jdbc.queryForObject("select room_type_id from rooms where id = ?", String::class.java, second))
            jdbc.update("update bookings set status = 'CANCELLED' where id = 'future'")
            jdbc.update("update reservations set status = 'CANCELLED' where booking_id = 'future'")

            // An overdue in-house guest still holds the room past the planned check-out.
            booking("overdue", "CHECKED_IN", clock.now.minus(day.multipliedBy(3)), clock.now.minus(day))
            row("overdue-1", "overdue", first, "IN_HOUSE")
            for (refused in refusal(first)) assertEquals("PROPERTY_ROOM_HAS_RESERVATION", refused["code"].asText())
            jdbc.update("update bookings set status = 'CHECKED_OUT', checked_out_at = now() where id = 'overdue'")
            jdbc.update("update reservations set status = 'CHECKED_OUT', checked_out_at = now() where id = 'overdue-1'")

            assertEquals("type-a2", call(put("$base/rooms/$first"), body = room("R1") + ("roomTypeId" to "type-a2"))["roomTypeId"].asText())
            assertFalse(
                call(delete("$base/rooms/$second"), body = emptyMap<String, String>())["isActive"].asBoolean(),
            )
        }

        @Test fun `operational status changes preserve occupancy and create or withdraw cleaning work`() {
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel-a'")
            for (code in listOf("OCCUPIED", "DIRTY", "MAINTENANCE")) {
                jdbc.update(
                    "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,'hotel-a',?,?,now(),now())",
                    "status-${code.lowercase()}",
                    code,
                    code,
                )
            }

            fun room(
                code: String,
                status: String,
            ) = room(code) + ("roomStatusId" to status)

            // CI-07: an empty room is never occupied, from creation on.
            val created = call(post("$base/rooms"), body = room("R0", "status-occupied"), expected = 409)
            assertEquals("PROPERTY_ROOM_NOT_IN_HOUSE", created["code"].asText())
            val id = call(post("$base/rooms"), body = room("R1", "status-a"), expected = 201)["id"].asText()

            fun change(
                status: String,
                expected: Int = 200,
            ): JsonNode {
                val current = call(get("$base/rooms/$id"))
                return call(
                    post("$base/rooms/$id/operational-status"),
                    body =
                        mapOf(
                            "statusId" to status,
                            "expectedUpdatedAt" to current["updatedAt"].asText(),
                            "reason" to "Kiểm tra vận hành",
                        ),
                    expected = expected,
                )
            }
            jdbc.execute(
                """
                create function reject_cleaning_work() returns trigger language plpgsql as 'begin
                  if NEW.origin = ''room_status_changed'' then raise exception ''Injected cleaning failure''; end if;
                  return NEW;
                end';
                create trigger reject_cleaning_work before insert on requests for each row execute function reject_cleaning_work();
                """.trimIndent(),
            )
            try {
                // An unexpected database failure keeps its generic API error; the whole operation must roll back.
                assertEquals("INTERNAL_ERROR", change("status-dirty", 500)["code"].asText())
                assertEquals("status-a", call(get("$base/rooms/$id"))["roomStatusId"].asText())
                assertEquals(0, jdbc.queryForObject("select count(*) from room_status_changes where room_id=?", Int::class.java, id))
            } finally {
                jdbc.execute("drop trigger reject_cleaning_work on requests; drop function reject_cleaning_work()")
            }
            val initial = call(get("$base/rooms/$id"))
            assertEquals(
                "PROPERTY_ROOM_STATUS_ACTION_REQUIRED",
                call(put("$base/rooms/$id"), body = room("R1", "status-dirty"), expected = 409)["code"].asText(),
            )
            assertEquals("status-dirty", change("status-dirty")["roomStatusId"].asText())
            val cleaning =
                jdbc.queryForObject(
                    "select id from requests where room_id=? and origin='room_status_changed'",
                    String::class.java,
                    id,
                )!!
            assertEquals(
                "PROPERTY_ROOM_STALE",
                call(
                    post("$base/rooms/$id/operational-status"),
                    body =
                        mapOf(
                            "statusId" to "status-a",
                            "expectedUpdatedAt" to initial["updatedAt"].asText(),
                            "reason" to "Stale request",
                        ),
                    expected = 409,
                )["code"].asText(),
            )
            assertEquals("status-a", change("status-a")["roomStatusId"].asText())
            assertEquals(
                "cancelled_by_reception",
                jdbc.queryForObject("select status from requests where id=?", String::class.java, cleaning),
            )
            assertEquals(2, jdbc.queryForObject("select count(*) from room_status_changes where room_id=?", Int::class.java, id))
            assertEquals(
                listOf("COMPLETE", "START", "PI_ABORT"),
                jdbc.queryForList(
                    "select o.lifecycle from diflow_outbox o join requests r on r.case_id=o.case_id " +
                        "where r.id=? and o.process_id='Process_StaffTask' order by o.sequence",
                    String::class.java,
                    cleaning,
                ),
            )

            assertEquals(
                "PROPERTY_ROOM_OCCUPANCY_MANAGED",
                change("status-occupied", 409)["code"].asText(),
            )

            // An occupied room keeps its occupancy state; housekeeping work must not overwrite it.
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-a", "hotel-a", "G-1", "Nguyen Van A")
            val day = java.time.Duration.ofDays(1)
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,checked_in_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) " +
                    "values ('stay','hotel-a','BK-stay','guest-a','DIRECT','CHECKED_IN',?,?,?,'OWNER','owner-a',now(),now())",
                java.sql.Timestamp.from(clock.now.minus(day)),
                java.sql.Timestamp.from(clock.now.plus(day)),
                java.sql.Timestamp.from(clock.now.minus(day)),
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_type_id,room_id,code,status,checked_in_at," +
                    "starts_at,expires_at) select 'BOOKING','stay-1','hotel-a',b.id,'type-a',?,'STAY0001','IN_HOUSE',b.checked_in_at," +
                    "b.check_in_at,b.check_out_at from bookings b where b.id = 'stay'",
                id,
            )
            jdbc.update("update rooms set room_status_id='status-occupied' where id = ?", id)
            assertEquals(
                "PROPERTY_ROOM_OCCUPANCY_MANAGED",
                change("status-a", 409)["code"].asText(),
            )
            assertEquals("status-occupied", jdbc.queryForObject("select room_status_id from rooms where id = ?", String::class.java, id))
            for (status in listOf("status-dirty", "status-maintenance", "status-occupied")) {
                assertEquals("PROPERTY_ROOM_OCCUPANCY_MANAGED", change(status, 409)["code"].asText())
            }
            // Other edits of the room do not touch its status rule.
            assertEquals("R1-B", call(put("$base/rooms/$id"), body = room("R1-B", "status-occupied"))["code"].asText())

            // Checked out, the room may be readied again but no longer occupied.
            jdbc.update("update bookings set status = 'CHECKED_OUT', checked_out_at = now() where id = 'stay'")
            jdbc.update("update reservations set status = 'CHECKED_OUT', checked_out_at = now() where id = 'stay-1'")
            jdbc.update("update rooms set room_status_id='status-dirty' where id = ?", id)
            assertEquals(
                "PROPERTY_ROOM_OCCUPANCY_MANAGED",
                change("status-occupied", 409)["code"].asText(),
            )
            assertEquals("status-a", change("status-a")["roomStatusId"].asText())

            // Under another PMS its mirror owns occupancy.
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            assertEquals("PROPERTY_PMS_STATUS_MANAGED", change("status-dirty", 409)["code"].asText())
        }

        @Test fun `direct room reactivation enforces current rights and active references across logins`() {
            val first = call(post("$base/rooms"), body = room("R1"), expected = 201)["id"].asText()
            val second = call(post("$base/rooms"), body = room("R2"), expected = 201)["id"].asText()
            jdbc.update("update rooms set is_active=false where id in (?,?)", first, second)
            val codes = mail.codes.size
            assertTrue(call(post("$base/rooms/$first/activate"))["isActive"].asBoolean())
            assertEquals(codes, mail.codes.size)
            call(post("$base/rooms/$first/activate"), expected = 409)
            jdbc.update("update floors set is_active=false where id='floor-a'")
            call(post("$base/rooms/$second/activate"), expected = 409)
            assertFalse(jdbc.queryForObject("select is_active from rooms where id=?", Boolean::class.java, second)!!)
            jdbc.update("update floors set is_active=true where id='floor-a'")
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.room.delete'")
            call(post("$base/rooms/$second/activate"), staff, expected = 403)
            val newLogin = login("OWNER", "owner-a@example.test", null)
            val afterLogin = mail.codes.size
            assertTrue(call(post("$base/rooms/$second/activate"), newLogin)["isActive"].asBoolean())
            assertEquals(afterLogin, mail.codes.size)
        }

        @Test fun `Owner scope Staff revocation and inactive Staff are enforced with existing tokens`() {
            call(get("/api/property/accommodations/hotel-b"), expected = 404)
            call(
                post("/api/property/accommodations/hotel-b/suspend"),
                body = mapOf("challengeId" to "missing", "code" to "123456"),
                expected = 404,
            )
            call(
                delete("/api/property/accommodations/hotel-b/floors/floor-b"),
                body = mapOf("challengeId" to "missing", "code" to "123456"),
                expected = 404,
            )
            call(
                delete("/api/property/accommodations/hotel-b/floors/missing"),
                body = mapOf("challengeId" to "missing", "code" to "123456"),
                expected = 404,
            )
            call(get("/api/property/accommodations/hotel-b/floors"), staff, expected = 404)
            call(get("$base/floors"), staff)
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.floor.read'")
            call(get("$base/floors"), staff, expected = 403)
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            call(get("$base/rooms"), staff, expected = 401)
        }

        @Test fun `Owner suspension requires OTP and direct resume and blocks existing Staff token`() {
            call(post("$base/suspend/challenge"), staff, expected = 403)
            val proof = verification("$base/suspend/challenge")
            call(post("$base/suspend"), body = proof)
            call(get("$base/floors"), staff, expected = 401)
            assertEquals("suspended", call(get(base))["status"].asText())
            clock.now = clock.now.plusSeconds(61)
            val resume = emptyMap<String, String>()
            call(post("$base/resume"), body = resume)
            call(get("$base/floors"), staff)
        }

        @Test fun `direct delete rechecks live reservations before changing the room`() {
            val id = call(post("$base/rooms"), body = room(), expected = 201)["id"].asText()
            jdbc.update(
                "insert into reservations(stay_kind,id,room_id,expires_at,accommodation_id,code) select 'GUEST_QR','new-stay', id, ?, accommodation_id, 'TEST0001' from rooms where id=?",
                java.sql.Timestamp.from(clock.now.plusSeconds(100)),
                id,
            )
            call(delete("$base/rooms/$id"), expected = 409)
            assertTrue(jdbc.queryForObject("select is_active from rooms where id=?", Boolean::class.java, id)!!)
            jdbc.update("delete from reservations where id='new-stay'")
            call(put("$base/rooms/$id"), body = room() + ("name" to "Changed"))
            call(delete("$base/rooms/$id"))
            assertFalse(jdbc.queryForObject("select is_active from rooms where id=?", Boolean::class.java, id)!!)
        }

        @Test fun `concurrent room creation and direct floor deactivation preserve active references`() {
            val proof = emptyMap<String, String>()
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)

            fun requestStatus(
                request: MockHttpServletRequestBuilder,
                token: String,
                body: Any,
            ): Int {
                ready.countDown()
                check(start.await(10, TimeUnit.SECONDS))
                return mvc
                    .perform(
                        request
                            .header("Authorization", "Bearer $token")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(body)),
                    ).andReturn()
                    .response.status
            }
            try {
                // Different actors ensure the accommodation lock, not a shared account lock, serializes the operations.
                val creation = pool.submit<Int> { requestStatus(post("$base/rooms"), owner, room()) }
                val deletion = pool.submit<Int> { requestStatus(delete("$base/floors/floor-a"), staff, proof) }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                val createdStatus = creation.get(20, TimeUnit.SECONDS)
                val deletedStatus = deletion.get(20, TimeUnit.SECONDS)
                assertTrue(
                    (createdStatus == 201 && deletedStatus == 409) || (createdStatus == 409 && deletedStatus == 200),
                    "Expected one valid ordering, got create=$createdStatus delete=$deletedStatus",
                )
                assertEquals(
                    0,
                    jdbc.queryForObject(
                        "select count(*) from rooms r join floors f on f.id=r.floor_id and " +
                            "f.accommodation_id=r.accommodation_id where r.is_active=true and f.is_active=false",
                        Int::class.java,
                    ),
                )
                if (deletedStatus == 409) {
                    assertTrue(jdbc.queryForObject("select is_active from floors where id='floor-a'", Boolean::class.java)!!)
                } else {
                    assertEquals(0, jdbc.queryForObject("select count(*) from rooms where accommodation_id='hotel-a'", Int::class.java))
                }
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `Owner accommodation list honors the current active permission catalog`() {
            call(get("/api/property/accommodations"))
            jdbc.update("update authorization_permissions set is_active=false where code='property.accommodation.read'")
            try {
                call(get("/api/property/accommodations"), expected = 403)
                call(get(base), expected = 403)
            } finally {
                jdbc.update("update authorization_permissions set is_active=true where code='property.accommodation.read'")
            }
            call(get("/api/property/accommodations"))
        }

        @Test fun `Owner and Staff cannot create hotels and normal updates cannot change lifecycle`() {
            val input = mapOf("name" to "New Hotel", "code" to "NEW", "type" to "custom-type")
            val creation =
                mapOf(
                    "accommodation" to input,
                    "customer" to mapOf("name" to "Customer", "email" to "new@example.test", "password" to "correct-password-123"),
                )
            call(post("/api/property/accommodations"), body = creation, expected = 403)
            call(post("/api/property/accommodations"), staff, creation, 403)
            val updated =
                call(
                    put("/api/property/accommodations/hotel-a"),
                    body =
                        input + mapOf("ownerId" to "owner-b", "status" to "suspended", "isActive" to false),
                )
            assertEquals("owner-a", updated["ownerId"].asText())
            assertEquals("active", updated["status"].asText())
            val page = call(get("/api/property/accommodations").param("size", "1"))
            assertEquals(1, page["items"].size())
            call(get("$base/floors").param("size", "101"), expected = 400)
        }

        @Test fun `room creation authorizes the caller before it judges the body`() {
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.room.create'")
            for (body in listOf(emptyMap<String, Any?>(), room("NO-ACCESS"))) {
                assertEquals("PROPERTY_FORBIDDEN", call(post("$base/rooms"), staff, body, 403)["code"].asText())
            }
            val missing = call(post("$base/rooms"), body = emptyMap<String, Any?>(), expected = 400)
            assertEquals("PROPERTY_INVALID_INPUT", missing["code"].asText())
            assertEquals("code", missing["params"]["field"].asText())
            val blank = call(post("$base/rooms"), body = room("BLANK-FLOOR") + ("floorId" to " "), expected = 400)
            assertEquals("floorId", blank["params"]["field"].asText())
            assertEquals(0, jdbc.queryForObject("select count(*) from rooms where code in ('NO-ACCESS','BLANK-FLOOR')", Int::class.java))
        }

        @Test fun `malformed list parameters use the local Property error contract`() {
            for (query in listOf("page=abc", "active=abc", "includeInactive=abc")) {
                val response = call(get("$base/floors?$query"), expected = 400)
                assertEquals("PROPERTY_INVALID_INPUT", response["code"].asText())
            }
        }

        @Test fun `accepted large accommodation metadata remains manageable with action verification`() {
            val longName = "A".repeat(70_000)
            call(put(base), body = mapOf("name" to longName, "code" to "hotel-a", "type" to "hotel"))
            assertEquals(
                longName,
                jdbc.queryForObject(
                    "select changes->'name'->>'after' from hotel_audit_events where accommodation_id='hotel-a' " +
                        "and action_code='property.accommodation.update' order by recorded_at desc limit 1",
                    String::class.java,
                ),
            )
            val longCode = "ROOM-" + "A".repeat(600)
            val roomId = call(post("$base/rooms"), body = room(longCode), expected = 201)["id"].asText()
            assertEquals(
                "$longCode · Room",
                jdbc.queryForObject(
                    "select l.entity_label from hotel_audit_event_links l join hotel_audit_events e on e.id=l.event_id " +
                        "where e.accommodation_id='hotel-a' and e.action_code='property.room.create' and l.entity_id=?",
                    String::class.java,
                    roomId,
                ),
            )
            val suspendProof = verification("$base/suspend/challenge")
            val suspended = call(post("$base/suspend"), body = suspendProof)
            assertEquals("suspended", suspended["status"].asText())
            assertEquals(longName, suspended["name"].asText())
            clock.now = clock.now.plusSeconds(61)
            val resumeProof = emptyMap<String, String>()
            assertEquals("active", call(post("$base/resume"), body = resumeProof)["status"].asText())
        }

        @Test fun `room type create and update reject missing or null capacities without changing storage`() {
            val valid: Map<String, Any?> =
                mapOf(
                    "code" to "CAPACITY",
                    "name" to "Capacity",
                    "standardAdult" to 1,
                    "standardChildren" to 1,
                    "maxAdult" to 2,
                    "maxChildren" to 2,
                )
            val existingId = call(post("$base/room-types"), body = valid, expected = 201)["id"].asText()
            for (field in listOf("standardAdult", "standardChildren", "maxAdult", "maxChildren")) {
                for (malformed in listOf(valid - field, valid + (field to null))) {
                    val failure = call(post("$base/room-types"), body = malformed + ("code" to "INVALID-$field"), expected = 400)
                    assertEquals("PROPERTY_INVALID_INPUT", failure["code"].asText())
                    call(put("$base/room-types/$existingId"), body = malformed, expected = 400)
                }
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from room_types where code like 'INVALID-%'", Int::class.java))
            val persisted = call(get("$base/room-types/$existingId"))
            assertEquals(1, persisted["standardAdult"].asInt())
            assertEquals(1, persisted["standardChildren"].asInt())
            assertEquals(2, persisted["maxAdult"].asInt())
            assertEquals(2, persisted["maxChildren"].asInt())
            val zero = valid + mapOf("code" to "ZERO", "standardAdult" to 0, "standardChildren" to 0, "maxAdult" to 0, "maxChildren" to 0)
            val zeroId = call(post("$base/room-types"), body = zero, expected = 201)["id"].asText()
            assertEquals(0, call(put("$base/room-types/$zeroId"), body = zero)["maxAdult"].asInt())
        }

        @Test fun `PMS onboarding is idempotent uses floor one and reconciles without creating unknown rooms`() {
            val root = "$base/pms-sync"
            val type = mapOf("name" to "PMS Double", "standardAdult" to 2, "standardChildren" to 0, "maxAdult" to 3, "maxChildren" to 1)
            val types = mapOf("items" to listOf(type))
            assertEquals(1, call(post("$root/room-types"), body = types)["created"].asInt())
            assertEquals(1, call(post("$root/room-types"), body = types)["unchanged"].asInt())
            val room = mapOf("name" to "PMS 101", "type" to "PMS Double", "status" to "READY")
            val rooms = mapOf("items" to listOf(room))
            assertEquals(1, call(post("$root/rooms"), body = rooms)["created"].asInt())
            assertEquals(1, call(post("$root/rooms"), body = rooms)["unchanged"].asInt())
            assertEquals(
                "Tầng 1",
                jdbc.queryForObject(
                    "select f.name from rooms r join floors f on f.id=r.floor_id where r.name='PMS 101'",
                    String::class.java,
                ),
            )
            val snapshot =
                mapOf(
                    "items" to
                        listOf(
                            mapOf("roomName" to "PMS 101", "status" to "MAINTENANCE"),
                            mapOf("roomName" to "Unknown", "status" to "READY"),
                        ),
                )
            val reconciled = call(post("$root/room-statuses"), body = snapshot)
            assertEquals("READY", reconciled["changed"][0]["from"].asText())
            assertEquals("MAINTENANCE", reconciled["changed"][0]["to"].asText())
            assertEquals("Unknown", reconciled["unmatched"][0].asText())
            assertEquals(1, call(post("$root/room-statuses"), body = snapshot)["unchanged"].asInt())
            assertEquals(0, jdbc.queryForObject("select count(*) from rooms where name='Unknown'", Int::class.java))
            val malformed =
                mapOf(
                    "items" to
                        listOf(
                            mapOf("roomName" to "PMS 101", "status" to "DIRTY"),
                            mapOf("roomName" to "Unknown", "status" to "deactivated"),
                        ),
                )
            call(post("$root/room-statuses"), body = malformed, expected = 400)
            assertEquals(
                "MAINTENANCE",
                jdbc.queryForObject(
                    "select s.code from rooms r join room_statuses s on s.id=r.room_status_id where r.name='PMS 101'",
                    String::class.java,
                ),
            )
            // The catalog import names rooms; a status it sends is a new room's only and never changes an existing one.
            val reimport = mapOf("items" to listOf(room + ("status" to "READY"), mapOf("name" to "PMS 102", "type" to "PMS Double")))
            val counts = call(post("$root/rooms"), body = reimport)
            assertEquals(listOf(1, 0, 1), listOf(counts["created"].asInt(), counts["updated"].asInt(), counts["unchanged"].asInt()))
            assertEquals(
                listOf("MAINTENANCE", "DIRTY"),
                jdbc.queryForList(
                    "select s.code from rooms r join room_statuses s on s.id=r.room_status_id where r.name in ('PMS 101','PMS 102') " +
                        "order by r.name",
                    String::class.java,
                ),
            )
            // Clients built before the profile catalog went away still send a source name: it is ignored, never a reason to refuse.
            assertEquals(1, call(post("$root/room-statuses"), body = snapshot + ("source" to "KiotViet"))["unchanged"].asInt())
            call(get("$root/profiles"), expected = 404)
        }

        @Test fun `a rooms import stamps the hotel's catalog sync that every device reads`() {
            val root = "$base/pms-sync"

            fun stamp() =
                jdbc.queryForMap("select pms_catalog_synced_at, pms_catalog_currency, updated_at from accommodations where id='hotel-a'")
            val before = stamp()
            val empty = call(get("$root/status"))
            assertTrue(empty["syncedAt"].isNull && empty["currency"].isNull)
            val type = mapOf("name" to "Stamp Type", "standardAdult" to 1, "standardChildren" to 0, "maxAdult" to 2, "maxChildren" to 0)
            call(post("$root/room-types"), body = mapOf("items" to listOf(type)))
            val rooms = listOf(mapOf("name" to "Stamp 101", "type" to "Stamp Type"))
            call(post("$root/rooms"), body = mapOf("items" to rooms, "currency" to "OTHER"))
            val status = call(get("$root/status"))
            assertEquals("OTHER", status["currency"].asText())
            assertFalse(status["syncedAt"].isNull)
            assertEquals("OTHER", stamp()["pms_catalog_currency"])
            // The hotel's own details did not change.
            assertEquals(before["updated_at"], stamp()["updated_at"])
            // No currency read is UNKNOWN; a value outside the three is refused and nothing of that import is kept.
            call(post("$root/rooms"), body = mapOf("items" to rooms))
            assertEquals("UNKNOWN", call(get("$root/status"))["currency"].asText())
            val kept = stamp()
            val more = rooms + mapOf("name" to "Stamp 102", "type" to "Stamp Type")
            val refused = call(post("$root/rooms"), body = mapOf("items" to more, "currency" to "EUR"), expected = 400)
            assertEquals("currency", refused["params"]["field"].asText())
            assertEquals(kept, stamp())
            assertEquals(0, jdbc.queryForObject("select count(*) from rooms where name='Stamp 102'", Int::class.java))
        }

        @Test fun `PMS hotel sync without a name keeps the name set in StayFlow`() {
            val root = "$base/pms-sync"
            val name = jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java)
            assertEquals(1, call(post("$root/hotel-info"), body = mapOf("address" to "12 Bạch Đằng"))["updated"].asInt())
            assertEquals(1, call(post("$root/hotel-info"), body = mapOf("address" to "12 Bạch Đằng"))["unchanged"].asInt())
            val saved = jdbc.queryForMap("select name, address from accommodations where id='hotel-a'")
            assertEquals(name, saved["name"])
            assertEquals("12 Bạch Đằng", saved["address"])
            call(post("$root/hotel-info"), body = mapOf("name" to " "), expected = 400)
            assertEquals(name, jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java))
        }

        @Test fun `receptionist PMS permissions allow both modes without manual catalog write access`() {
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff'")
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                    "permission_code) select 'staff','hotel-a',permission_code from " +
                    "authorization_role_template_permissions where role_code='receptionist'",
            )
            val root = "$base/pms-sync"
            call(post("$root/hotel-info"), staff, mapOf("name" to "PMS Hotel"))
            call(
                post("$root/room-types"),
                staff,
                mapOf(
                    "items" to
                        listOf(
                            mapOf(
                                "name" to "PMS Type",
                                "standardAdult" to 1,
                                "standardChildren" to 0,
                                "maxAdult" to 2,
                                "maxChildren" to 0,
                            ),
                        ),
                ),
            )
            call(
                post("$root/rooms"),
                staff,
                mapOf(
                    "items" to listOf(mapOf("name" to "PMS Reception", "type" to "PMS Type", "status" to "READY")),
                ),
            )
            val snapshot = mapOf("items" to listOf(mapOf("roomName" to "PMS Reception", "status" to "DIRTY")))
            assertEquals(1, call(post("$root/room-statuses"), staff, snapshot)["changed"].size())
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from authorization_staff_permissions where staff_id='staff' and " +
                        "permission_code='property.room.update'",
                    Int::class.java,
                ),
            )
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.pms_sync.onboard'",
            )
            call(post("$root/rooms"), staff, mapOf("items" to emptyList<Any>()), 403)
            call(post("$root/room-statuses"), staff, snapshot)
            // The hotel's sync record is read by whoever runs its PMS sync, without the hotel details read; with neither
            // PMS permission it is refused.
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.accommodation.read'",
            )
            assertEquals("UNKNOWN", call(get("$root/status"), staff)["currency"].asText())
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.pms_sync.realtime'",
            )
            call(get("$root/status"), staff, expected = 403)
        }

        @Test fun `PMS writes use Staff activity once per change and roll back when activity fails`() {
            val root = "$base/pms-sync"
            val input = mapOf("items" to listOf(mapOf("name" to "PMS Staff", "type" to "T", "status" to "READY")))
            call(post("$root/rooms"), staff, input)

            fun roomActivities() = jdbc.queryForObject("select count(*) from staff_activities where target_type='ROOM'", Int::class.java)
            assertEquals(1, roomActivities())
            call(post("$root/rooms"), staff, input)
            assertEquals(1, roomActivities())
            val snapshot = mapOf("items" to listOf(mapOf("roomName" to "PMS Staff", "status" to "DIRTY")))
            call(post("$root/room-statuses"), staff, snapshot)
            assertEquals(2, roomActivities())
            call(post("$root/room-statuses"), staff, snapshot)
            assertEquals(2, roomActivities())
            activity.fail = true
            call(
                post("$root/room-statuses"),
                staff,
                snapshot + ("items" to listOf(mapOf("roomName" to "PMS Staff", "status" to "MAINTENANCE"))),
                503,
            )
            assertEquals(
                "DIRTY",
                jdbc.queryForObject(
                    "select s.code from rooms r join room_statuses s on s.id=r.room_status_id where r.name='PMS Staff'",
                    String::class.java,
                ),
            )
            assertEquals(2, roomActivities())
        }

        @Test fun `PMS sync honors revoked staff permission and rejects duplicate room names atomically`() {
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='property.pms_sync.realtime'",
            )
            call(post("$base/pms-sync/room-statuses"), staff, mapOf("items" to emptyList<Any>()), 403)
            val duplicates =
                mapOf(
                    "items" to listOf(mapOf("roomName" to "101", "status" to "READY"), mapOf("roomName" to "101", "status" to "DIRTY")),
                )
            call(post("$base/pms-sync/room-statuses"), body = duplicates, expected = 400)
        }

        @Test fun `PMS catalog import needs onboarding until the hotel's reading recipe is confirmed, then PMS sync`() {
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code like 'property.pms_sync.%'",
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                    "values ('staff','hotel-a','property.pms_sync.realtime')",
            )
            val root = "$base/pms-sync"
            val type =
                mapOf("name" to "PMS Type", "standardAdult" to 1, "standardChildren" to 0, "maxAdult" to 2, "maxChildren" to 0)
            val imports =
                listOf(
                    "$root/hotel-info" to mapOf("address" to "1 PMS Street"),
                    "$root/room-types" to mapOf("items" to listOf(type)),
                    "$root/rooms" to mapOf("items" to listOf(mapOf("name" to "PMS 101", "type" to "PMS Type"))),
                )

            fun recipe(
                hotel: String,
                key: Char,
                version: Int,
                confirmed: Boolean,
            ) = jdbc.update(
                "insert into pmsautomation_recipes(scope_key,version,accommodation_id,origin,status,body,body_hash," +
                    "learned_by_type,learned_by_id,confirmed_by_type,confirmed_by_id,confirmed_at) values " +
                    "(?,?,?,'https://pms.example.test',?,'{}'::jsonb,repeat('b',64),'OWNER','owner',?,?,?)",
                key.toString().repeat(64),
                version,
                hotel,
                if (confirmed) "ACTIVE" else "DRAFT",
                if (confirmed) "OWNER" else null,
                if (confirmed) "owner" else null,
                if (confirmed) java.sql.Timestamp.from(clock.now) else null,
            )
            imports.forEach { (path, body) -> call(post(path), staff, body, 403) }
            // A draft is not confirmed, and another hotel's confirmed recipe does not count.
            recipe("hotel-a", 'a', 2, confirmed = false)
            recipe("hotel-b", 'c', 1, confirmed = true)
            imports.forEach { (path, body) -> call(post(path), staff, body, 403) }
            recipe("hotel-a", 'a', 1, confirmed = true)
            imports.forEach { (path, body) -> call(post(path), staff, body) }
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from rooms where accommodation_id='hotel-a' and name='PMS 101'",
                    Int::class.java,
                ),
            )
            // Once the recipe is confirmed, onboarding alone no longer imports the catalog.
            jdbc.update(
                "update authorization_staff_permissions set permission_code='property.pms_sync.onboard' " +
                    "where staff_id='staff' and permission_code='property.pms_sync.realtime'",
            )
            call(post("$root/rooms"), staff, mapOf("items" to emptyList<Any>()), 403)
        }

        @Test fun `accommodation time zone is exposed and Owner updates keep or validate it`() {
            val details = mapOf("name" to "hotel-a", "code" to "hotel-a", "type" to "hotel")
            val read = call(get(base))
            assertEquals("Asia/Ho_Chi_Minh", read["timeZone"].asText())
            assertEquals("EXTERNAL", read["pmsProfileId"].asText())
            assertEquals("Asia/Bangkok", call(put(base), body = details + ("timeZone" to "Asia/Bangkok"))["timeZone"].asText())
            assertEquals("Asia/Bangkok", call(put(base), body = details + ("name" to "Renamed"))["timeZone"].asText())
            for (zone in listOf("+07:00", "GMT+7", "Asia/Hanoi", "")) {
                val rejected = call(put(base), body = details + ("timeZone" to zone), expected = 400)
                assertEquals("PROPERTY_INVALID_INPUT", rejected["code"].asText())
                assertEquals("timeZone", rejected["params"]["field"].asText())
            }
            assertEquals(
                "Asia/Bangkok",
                jdbc.queryForObject("select time_zone from accommodations where id='hotel-a'", String::class.java),
            )
            assertEquals("Asia/Bangkok", call(get("/api/property/accommodations"))["items"][0]["timeZone"].asText())
            val context = requireNotNull(accommodationContext.execute("hotel-a"))
            assertEquals("Asia/Bangkok", context.timeZone)
            assertEquals("EXTERNAL", context.pmsProfileId)
        }

        @Test fun `direct PMS selection requires Owner authority and one of the two modes`() {
            val path = "$base/pms-profile"

            fun proof(
                profileId: String?,
                token: String = owner,
            ): Map<String, String?> = mapOf("profileId" to profileId)

            fun challenges() =
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java)
            call(put("/api/property/accommodations/hotel-b/pms-profile"), body = mapOf("profileId" to "StayFlow"), expected = 404)
            val unknown = call(put(path), body = mapOf("profileId" to "Unknown"), expected = 404)
            assertEquals("PROPERTY_PMS_PROFILE_NOT_FOUND", unknown["code"].asText())
            assertEquals(
                "PROPERTY_ACCOMMODATION_STATE_UNCHANGED",
                call(put(path), body = mapOf("profileId" to "EXTERNAL"), expected = 409)["code"].asText(),
            )
            // No PMS chosen means StayFlow, so clearing the profile is refused instead of being a third mode.
            for (blank in listOf(null, " ")) {
                val refused = call(put(path), body = mapOf("profileId" to blank), expected = 400)
                assertEquals("PROPERTY_INVALID_INPUT", refused["code"].asText())
                assertEquals("profileId", refused["params"]["field"].asText())
            }
            // Vendor names are no modes: only StayFlow and EXTERNAL exist.
            for (vendor in listOf("KiotViet", "KhachSanSo", "external")) {
                assertEquals(
                    "PROPERTY_PMS_PROFILE_NOT_FOUND",
                    call(put(path), body = mapOf("profileId" to vendor), expected = 404)["code"].asText(),
                )
            }
            assertEquals(0, challenges())

            val accepted = proof("StayFlow")
            val selected = call(put(path), body = accepted)
            assertEquals("StayFlow", selected["pmsProfileId"].asText())
            assertEquals("StayFlow", call(get(base))["pmsProfileId"].asText())
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from finance_business_days where accommodation_id='hotel-a' and closed_at is null",
                    Int::class.java,
                ),
            )
            val openedDate =
                jdbc.queryForObject(
                    "select business_date from finance_business_days where accommodation_id='hotel-a'",
                    java.time.LocalDate::class.java,
                )
            assertEquals(clock.instant().atZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).toLocalDate(), openedDate)
            call(put(path), body = accepted, expected = 409)

            call(put(path), staff, mapOf("profileId" to "EXTERNAL"), 403)
            // The list of what blocks the switch has the switch's guard: the Owner reads it, staff and other hotels do not.
            call(get("$path/holds"), staff, expected = 403)
            call(get("/api/property/accommodations/hotel-b/pms-profile/holds"), expected = 404)
            assertTrue(call(get("$path/holds")).fields().asSequence().all { it.value.isEmpty || it.value.isNull })
            // Decisions I10, T11b: native mode stays while StayFlow holds anything; the error reports how many of each hold.
            val early = proof("EXTERNAL")
            nativeMoneyHolds()

            fun refused(): JsonNode {
                val refused = call(put(path), body = mapOf("profileId" to "EXTERNAL"), expected = 409)
                assertEquals("PROPERTY_PMS_NATIVE_MONEY_OPEN", refused["code"].asText())
                assertEquals(
                    "StayFlow",
                    jdbc.queryForObject("select pms_profile_id from accommodations where id='hotel-a'", String::class.java),
                )
                return refused["params"]
            }
            val holds = refused()
            assertEquals("PROPERTY_PMS_NATIVE_MONEY_OPEN", call(put(path), body = early, expected = 409)["code"].asText())
            assertCounts(holds, inHouse = 1, awaiting = 1, deposits = 1, balances = 0, openCashShift = 1, debts = 1)
            // The list names every item with the id and code the owner opens it by, and is the list the switch refused on.
            val listed = call(get("$path/holds"))
            assertEquals(
                mapOf(
                    "inHouse" to 1,
                    "awaitingBookings" to 1,
                    "deposits" to 1,
                    "balances" to 0,
                    "openCashShift" to 1,
                    "debts" to 1,
                ),
                mapOf(
                    "inHouse" to listed["inHouse"].size(),
                    "awaitingBookings" to listed["awaitingBookings"].size(),
                    "deposits" to listed["deposits"].size(),
                    "balances" to listed["balances"].size(),
                    "openCashShift" to if (listed["openCashShift"].isNull) 0 else 1,
                    "debts" to listed["debts"].size(),
                ),
            )
            val stay = listed["inHouse"][0]
            assertEquals(listOf("W101"), stay["rooms"].map { it.asText() })
            assertTrue(stay["bookingId"].isNull)
            assertEquals("walk-in", stay["reservationId"].asText())
            assertEquals("WALK0001", stay["stayCode"].asText())
            assertEquals(550000, stay["due"].asLong())
            assertEquals("booking-pending", listed["awaitingBookings"][0]["bookingId"].asText())
            assertEquals("BK26-0003", listed["awaitingBookings"][0]["bookingCode"].asText())
            assertEquals("booking-deposit", listed["deposits"][0]["bookingId"].asText())
            assertEquals("BK26-0002", listed["deposits"][0]["bookingCode"].asText())
            assertEquals(200000, listed["deposits"][0]["paid"].asLong())
            assertEquals("shift-open", listed["openCashShift"]["shiftId"].asText())
            assertEquals("2026-09-06", listed["openCashShift"]["businessDate"].asText())
            assertEquals(1, listed["openCashShift"]["sequence"].asInt())
            assertEquals("debt-open", listed["debts"][0]["debtId"].asText())
            assertEquals("AR26-0001", listed["debts"][0]["code"].asText())
            assertEquals("AR", listed["debts"][0]["kind"].asText())
            assertEquals("Synthetic debtor", listed["debts"][0]["partyName"].asText())
            assertEquals(100000, listed["debts"][0]["remaining"].asLong())

            // A fully paid stay in house still holds until its native checkout ends it.
            payment("payment-walk-in", "folio-walk-in", 550000)
            assertCounts(refused(), inHouse = 1, awaiting = 1, deposits = 1, balances = 0, openCashShift = 1, debts = 1)
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checked_out_at=now(),checkout_finalized_at=now() where id='walk-in'",
            )
            assertCounts(refused(), inHouse = 0, awaiting = 1, deposits = 1, balances = 0, openCashShift = 1, debts = 1)
            // A booking awaiting arrival blocks with no money at all: it is cancelled or checked in first.
            jdbc.update("update bookings set status='CANCELLED' where id='booking-pending'")
            assertCounts(refused(), inHouse = 0, awaiting = 0, deposits = 1, balances = 0, openCashShift = 1, debts = 1)
            // A cancelled booking's kept deposit is still owed back: open money whatever became of the booking.
            jdbc.update("update bookings set status='CANCELLED' where id='booking-deposit'")
            assertCounts(refused(), inHouse = 0, awaiting = 0, deposits = 0, balances = 1, openCashShift = 1, debts = 1)
            val owed = call(get("$path/holds"))["balances"][0]
            assertEquals("folio-deposit", owed["folioId"].asText())
            assertEquals("booking-deposit", owed["bookingId"].asText())
            assertEquals("BK26-0002", owed["bookingCode"].asText())
            assertEquals(-200000, owed["balance"].asLong())
            payment("refund-deposit", "folio-deposit", 200000, refund = true)
            assertCounts(refused(), inHouse = 0, awaiting = 0, deposits = 0, balances = 0, openCashShift = 1, debts = 1)
            jdbc.update("delete from cash_shifts where id='shift-open'")
            assertCounts(refused(), inHouse = 0, awaiting = 0, deposits = 0, balances = 0, openCashShift = 0, debts = 1)
            jdbc.update("update debts set settled=total,status='SETTLED' where id='debt-open'")
            val external = call(put(path), body = proof("EXTERNAL"))
            assertEquals("EXTERNAL", external["pmsProfileId"].asText())
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from staff_activities where target_type='ACCOMMODATION'", Int::class.java),
            )
        }

        /** One of each thing StayFlow can hold for hotel-a (decision T11b), seeded as Billing and Finance store them. */
        private fun nativeMoneyHolds() {
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('room-walk-in','hotel-a','W101','type-a','floor-a','status-a',now(),now())",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,room_id,room_type_id,code,rate_plan,base_amount,room_total," +
                    "priced_dates,status,starts_at,checked_in_at,expires_at,created_at,updated_at) values ('WALK_IN','walk-in'," +
                    "'hotel-a','room-walk-in','type-a','WALK0001','DAY',500000,500000,'[{\"date\":\"2026-09-06\",\"amount\":500000}]'," +
                    "'IN_HOUSE',now(),now(),now()+interval '1 day',now(),now())",
            )
            // The folio and its primary member commit together: the member key is checked at commit.
            TransactionTemplate(transactions).executeWithoutResult {
                jdbc.update(
                    "insert into folios(id,accommodation_id,status,primary_reservation_id,created_at,updated_at) " +
                        "values ('folio-walk-in','hotel-a','OPEN','walk-in',now(),now())",
                )
                jdbc.update(
                    "insert into folio_reservations(accommodation_id,folio_id,reservation_id,money_kind) " +
                        "values ('hotel-a','folio-walk-in','walk-in','STAY'),('hotel-a','folio-walk-in','walk-in','SERVICE')",
                )
            }
            jdbc.update(
                "insert into folio_charges(id,accommodation_id,folio_id,type,money_kind,description," +
                    "quantity,unit_amount,amount,vat_percent," +
                    "vat_amount,ref_type,ref_id,origin_reservation_id,created_at,updated_at) values ('charge-walk-in','hotel-a'," +
                    "'folio-walk-in','ROOM','STAY','Native room',1,500000,500000,10,50000,'RESERVATION','walk-in','walk-in',now(),now())",
            )
            com.diid.stayflow.guest.GuestFixtures
                .insert(jdbc, "guest-a", "hotel-a", "G-1", "Nguyen Van A")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values ('booking-deposit','hotel-a','BK26-0002'," +
                    "'guest-a','DIRECT','CONFIRMED',now()+interval '2 days',now()+interval '3 days','OWNER','owner-a',now(),now())",
            )
            jdbc.update(
                "insert into folios(id,accommodation_id,booking_id,status,created_at,updated_at) " +
                    "values ('folio-deposit','hotel-a','booking-deposit','OPEN',now(),now())",
            )
            payment("payment-deposit", "folio-deposit", 200000)
            // A booking awaiting arrival that took no money and has no folio yet.
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values ('booking-pending','hotel-a','BK26-0003'," +
                    "'guest-a','DIRECT','CONFIRMED',now()+interval '4 days',now()+interval '5 days','OWNER','owner-a',now(),now())",
            )
            jdbc.update(
                "insert into cash_shifts(id,accommodation_id,business_date,sequence,mode_at_open,status,opening_cash," +
                    "opened_by_actor_type,opened_by_actor_id,opened_at,created_at,updated_at) " +
                    "values ('shift-open','hotel-a','2026-09-06',1,'DAILY','OPEN',0,'OWNER','owner-a',now(),now(),now())",
            )
            jdbc.update(
                "insert into debts(id,accommodation_id,code,kind,party_name,total,status,created_at,updated_at) " +
                    "values ('debt-open','hotel-a','AR26-0001','AR','Synthetic debtor',100000,'OPEN',now(),now())",
            )
        }

        /** The error envelope carries scalars only (backend README), so the holds are flat counts, never lists. */
        private fun assertCounts(
            params: JsonNode,
            inHouse: Int,
            awaiting: Int,
            deposits: Int,
            balances: Int,
            openCashShift: Int,
            debts: Int,
        ) {
            assertTrue(params.fields().asSequence().all { it.value.isInt }, "params must be flat counts: $params")
            assertEquals(
                mapOf(
                    "inHouseCount" to inHouse,
                    "awaitingBookingCount" to awaiting,
                    "depositCount" to deposits,
                    "openBalanceCount" to balances,
                    "openCashShiftCount" to openCashShift,
                    "debtCount" to debts,
                ),
                params.fields().asSequence().associate { it.key to it.value.asInt() },
            )
        }

        private fun payment(
            id: String,
            folioId: String,
            amount: Long,
            refund: Boolean = false,
        ) {
            jdbc.update(
                "insert into cash_entries(id,accommodation_id,business_date,direction,group_code,amount,method,status,created_at," +
                    "updated_at) values (?,'hotel-a','2026-09-06',?,?,?,'CASH','POSTED',now(),now())",
                id,
                if (refund) "OUT" else "IN",
                if (refund) "REFUND" else "ROOM_PAYMENT",
                amount,
            )
            jdbc.update(
                "insert into payments(id,accommodation_id,folio_id,kind,method,amount,idempotency_key,request_fingerprint," +
                    "cash_entry_id,received_by_actor_type,received_by_actor_id,paid_at,created_at,updated_at) " +
                    "values (?,'hotel-a',?,?,'CASH',?,?,'fingerprint',?,'OWNER','owner-a',now(),now(),now())",
                id,
                folioId,
                if (refund) "REFUND" else "PAYMENT",
                amount,
                id,
                id,
            )
        }

        @Test fun `native mode rejects external PMS sync writes`() {
            val root = "$base/pms-sync"
            jdbc.update("update accommodations set pms_profile_id='StayFlow' where id='hotel-a'")
            val type = mapOf("name" to "PMS Double", "standardAdult" to 2, "standardChildren" to 0, "maxAdult" to 3, "maxChildren" to 1)
            val writes =
                listOf(
                    "hotel-info" to mapOf("name" to "PMS Hotel"),
                    "room-types" to mapOf("items" to listOf(type)),
                    "rooms" to mapOf("items" to listOf(mapOf("name" to "101", "type" to "T", "status" to "READY"))),
                    "room-statuses" to mapOf("items" to listOf(mapOf("roomName" to "101", "status" to "DIRTY"))),
                )
            for ((path, body) in writes) {
                for (token in listOf(owner, staff)) {
                    assertEquals("PROPERTY_PMS_MODE_NATIVE", call(post("$root/$path"), token, body, 409)["code"].asText())
                }
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from room_types where name='PMS Double'", Int::class.java))
            assertEquals("hotel-a", jdbc.queryForObject("select name from accommodations where id='hotel-a'", String::class.java))
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            assertEquals(1, call(post("$root/room-types"), body = writes[1].second)["created"].asInt())
        }

        @Test fun `system ports read PMS mode room facts and room types within the caller transaction and scope`() {
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values " +
                    "('dirty-a','hotel-a','DIRTY','Dirty',now(),now())",
            )
            for ((id, scope, status, active) in listOf(
                listOf("room-a1", "hotel-a", "status-a", true),
                listOf("room-a2", "hotel-a", "dirty-a", false),
                listOf("room-b1", "hotel-b", "status-b", true),
            )) {
                val suffix = (scope as String).removePrefix("hotel-")
                jdbc.update(
                    "insert into rooms(id,accommodation_id,code,name,room_type_id,floor_id,room_status_id," +
                        "is_active,created_at,updated_at) values (?,?,?,null,?,?,?,?,now(),now())",
                    id,
                    scope,
                    (id as String).uppercase(),
                    "type-$suffix",
                    "floor-$suffix",
                    status,
                    active,
                )
            }
            val all = roomFacts.execute(RoomAvailabilityFactsQuery("hotel-a")).sortedBy { it.roomId }
            assertEquals(listOf("room-a1", "room-a2"), all.map { it.roomId })
            assertEquals(listOf("READY", "DIRTY"), all.map { it.statusCode })
            assertEquals(listOf(true, false), all.map { it.isActive })
            assertEquals("ROOM-A1", all[0].roomCode)
            assertEquals("type-a", all[0].roomTypeId)
            assertEquals("floor-a", all[0].floorId)
            assertEquals(
                listOf("room-a1"),
                roomFacts.execute(RoomAvailabilityFactsQuery("hotel-a", setOf("room-a1", "room-b1", "missing"))).map { it.roomId },
            )
            assertTrue(roomFacts.execute(RoomAvailabilityFactsQuery("hotel-a", emptySet())).isEmpty())
            assertEquals(listOf("room-b1"), roomFacts.execute(RoomAvailabilityFactsQuery("hotel-b")).map { it.roomId })

            val types = roomTypeFacts.execute("hotel-a")
            assertEquals(listOf("type-a"), types.map { it.id })
            assertEquals(
                listOf("T", "Type", 1, 0, 2, 0, true),
                types[0].let {
                    listOf(it.code, it.name, it.standardAdult, it.standardChildren, it.maxAdult, it.maxChildren, it.isActive)
                },
            )
            assertEquals(listOf("type-b"), roomTypeFacts.execute("hotel-b").map { it.id })

            val external = pmsMode.execute("hotel-a")
            assertEquals("owner-a", external.ownerId)
            assertEquals("active", external.status)
            assertEquals("Asia/Ho_Chi_Minh", external.timeZone)
            assertEquals("EXTERNAL", external.pmsProfileId)
            assertFalse(external.native)
            val native =
                TransactionTemplate(transactions).execute { status ->
                    jdbc.update("update accommodations set pms_profile_id='StayFlow', time_zone='Asia/Bangkok' where id='hotel-a'")
                    pmsMode.execute("hotel-a").also { status.setRollbackOnly() }
                }
            assertNotNull(native)
            assertTrue(native!!.native)
            assertEquals("StayFlow", native.pmsProfileId)
            assertEquals("Asia/Bangkok", native.timeZone)
            assertFalse(pmsMode.execute("hotel-a").native)
            jdbc.update("update accommodations set deleted_at=now() where id='hotel-b'")
            for (id in listOf("hotel-b", "missing")) {
                val failure =
                    try {
                        pmsMode.execute(id)
                        fail("Expected $id to be missing")
                    } catch (expected: PropertyFailure) {
                        expected
                    }
                assertEquals("PROPERTY_NOT_FOUND", failure.code)
            }
        }
    }
