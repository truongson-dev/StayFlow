package com.diid.stayflow.guest

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.command.MarkCheckinGroupUsedCommand
import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand
import com.diid.stayflow.guest.application.command.StayPersonInput
import com.diid.stayflow.guest.application.port.inbound.EnsureGuestProfileUseCase
import com.diid.stayflow.guest.application.port.inbound.MarkCheckinGroupUsedUseCase
import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupForReceptionUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.port.inbound.RecognizeReturningGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.query.RecognizeGuestQuery
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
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
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Import(GuestPostgresIntegrationTest.TestAdapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class GuestPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val registerStayIdentities: RegisterStayIdentitiesUseCase,
        private val readCheckinGroupForReception: ReadCheckinGroupForReceptionUseCase,
        private val markCheckinGroupUsed: MarkCheckinGroupUsedUseCase,
        private val scheduleIdentityPurge: ScheduleIdentityPurgeUseCase,
        private val ensureGuestProfile: EnsureGuestProfileUseCase,
        private val readGuestSummaries: ReadGuestSummariesUseCase,
        private val recognizeReturningGuest: RecognizeReturningGuestUseCase,
        private val purge: PurgeGuestIdentitiesUseCase,
        private val identityReader: com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase,
    ) {
        companion object {
            private val START = Instant.parse("2026-09-06T12:00:00Z")

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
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
        }

        class TestClock : Clock() {
            var now: Instant = START

            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun guestTestClock() = TestClock()
        }

        private lateinit var owner: String
        private lateinit var client: String
        private val staff = "/api/guest/accommodations/hotel-a"
        private val public = "/api/guest/public/accommodations/hotel-a"

        @BeforeEach fun seed() {
            clock.now = START
            client = "10.0.${UUID.randomUUID().hashCode() and 0xff}.${UUID.randomUUID().hashCode() and 0xff}-${UUID.randomUUID()}"
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for ((id, hotel) in listOf("owner-a" to "hotel-a", "owner-b" to "hotel-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','EXTERNAL',now(),now())",
                    hotel,
                    id,
                    hotel,
                    hotel,
                )
            }
            staffMember("staff", null)
            staffMember("limited", listOf("guest.guest.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
        }

        private fun staffMember(
            id: String,
            permissions: List<String>?,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes," +
                    "created_at,updated_at) values (?,'hotel-a',?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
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
            if (permissions == null) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                        "select ?,'hotel-a',code from authorization_permissions where staff_assignable=true",
                    id,
                )
            } else {
                permissions.forEach {
                    jdbc.update(
                        "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel-a',?)",
                        id,
                        it,
                    )
                }
            }
        }

        private fun send(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
            groupToken: String? = null,
        ): MockHttpServletResponse {
            if (token != null) request.header("Authorization", "Bearer $token")
            if (groupToken != null) request.header("X-Group-Token", groupToken)
            request.header("X-Real-IP", client)
            if (body != null) {
                request
                    .contentType(
                        MediaType.APPLICATION_JSON,
                    ).content(if (body is String) body.toByteArray() else json.writeValueAsBytes(body))
            }
            return mvc.perform(request).andReturn().response
        }

        private fun call(
            request: MockHttpServletRequestBuilder,
            token: String? = owner,
            body: Any? = null,
            expected: Int = 200,
            groupToken: String? = null,
        ): JsonNode {
            val response = send(request, token, body, groupToken)
            // A successful creation contains a private group token; diagnostics must never print the payload.
            val errorCode =
                runCatching {
                    json
                        .readTree(response.contentAsString)
                        .takeIf { it.has("message") }
                        ?.get("code")
                        ?.asText()
                }.getOrNull()
            assertEquals(expected, response.status, "$request: ${errorCode ?: "unexpected status"}")
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun failure(
            request: MockHttpServletRequestBuilder,
            expected: Int,
            code: String,
            token: String? = owner,
            body: Any? = null,
            groupToken: String? = null,
        ): JsonNode {
            val error = call(request, token, body, expected, groupToken)
            assertEquals(code, error["code"].asText(), error.toString())
            return error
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

        private fun person(
            fullName: String,
            documentNumber: String?,
            dateOfBirth: String = "1990-01-02",
        ) = mapOf(
            "fullName" to fullName,
            "dateOfBirth" to dateOfBirth,
            "documentNumber" to documentNumber,
            "nationality" to "VN",
            "gender" to "female",
            "address" to "12 Tran Phu, Da Nang",
        )

        private fun createGroup(
            representative: Map<String, Any?> = person("Nguyen Thi Lan", "012345678901"),
            accommodation: String = "hotel-a",
            members: List<Map<String, Any?>> = emptyList(),
            requestKey: String? = null,
            paymentMode: String? = null,
            expected: Int = 201,
        ): JsonNode =
            call(
                post("/api/guest/public/accommodations/$accommodation/checkin-groups").also {
                    if (requestKey !=
                        null
                    ) {
                        it.header("Idempotency-Key", requestKey)
                    }
                },
                null,
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-09",
                    "purpose" to "leisure",
                    "roomPreference" to "deluxe",
                    "otaSource" to "not_online",
                    "representative" to representative,
                    "members" to members,
                ) + paymentMode?.let { mapOf("paymentMode" to it) }.orEmpty(),
                expected,
            )

        @Test fun `public declarations require assigned coverage and existing declaration survives reassignment`() {
            val created = createGroup()
            val token = created["groupToken"].asText()
            val subscriptionId =
                jdbc.queryForObject(
                    "select subscription_id from subscription_properties where accommodation_id='hotel-a'",
                    String::class.java,
                )!!
            val count = jdbc.queryForObject("select count(*) from guest_checkin_groups where accommodation_id='hotel-a'", Int::class.java)
            jdbc.update("delete from subscription_properties where accommodation_id='hotel-a'")
            failure(get("$public/checkin-groups/options"), 403, "SUBSCRIPTION_REQUIRED", null)
            failure(get("$public/checkin-groups/me"), 403, "SUBSCRIPTION_REQUIRED", null, groupToken = token)
            assertEquals("SUBSCRIPTION_REQUIRED", createGroup(expected = 403)["code"].asText())
            assertEquals(
                count,
                jdbc.queryForObject("select count(*) from guest_checkin_groups where accommodation_id='hotel-a'", Int::class.java),
            )
            jdbc.update("insert into subscription_properties(subscription_id,accommodation_id) values (?,'hotel-a')", subscriptionId)
            call(get("$public/checkin-groups/options"), null)
            assertEquals(created["code"].asText(), call(get("$public/checkin-groups/me"), null, groupToken = token)["code"].asText())
        }

        private fun booking(
            id: String,
            bookerGuestId: String,
        ) {
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values (?,'hotel-a',?,?,'DIRECT','CONFIRMED'," +
                    "now(),now() + interval '2 days','OWNER','owner-a',now(),now())",
                id,
                id.uppercase(),
                bookerGuestId,
            )
        }

        @Test fun `public creation retries replay one encrypted credential and never duplicate people`() {
            val requestKey = "ab".repeat(32)
            val created = createGroup(requestKey = requestKey)
            val replayed = createGroup(requestKey = requestKey)
            assertEquals(created, replayed)
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_checkin_submissions", Int::class.java))
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from guest_checkin_groups where accommodation_id='hotel-a'", Int::class.java),
            )
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from guest_common where checkin_group_id=?",
                    Int::class.java,
                    created["groupId"].asText(),
                ),
            )
            val audit =
                jdbc.queryForMap(
                    "select actor_type, details::text as details from hotel_audit_events where action_code='guest.declaration_created' and target_id=?",
                    created["groupId"].asText(),
                )
            assertEquals("GUEST", audit["actor_type"])
            assertFalse((audit["details"] as String).contains(created["groupToken"].asText()))
            assertFalse((audit["details"] as String).contains("012345678901"))
            val encrypted = jdbc.queryForObject("select secret_ciphertext from guest_checkin_submissions", String::class.java)!!
            assertFalse(encrypted.contains(created["groupToken"].asText()))
            val changed =
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-10",
                    "purpose" to "leisure",
                    "roomPreference" to "deluxe",
                    "otaSource" to "not_online",
                    "representative" to person("Nguyen Thi Lan", "012345678901"),
                )
            call(post("$public/checkin-groups").header("Idempotency-Key", requestKey), null, changed, 409)
            // Closed submissions consume their request key, but keep no usable browser credential.
            jdbc.update("update guest_checkin_groups set status='USED',token_hash=NULL where id=?", created["groupId"].asText())
            createGroup(requestKey = requestKey, expected = 409)
            purge.execute()
            assertNull(jdbc.queryForObject("select secret_ciphertext from guest_checkin_submissions", String::class.java))
            assertEquals(1, jdbc.queryForObject("select count(*) from guest_checkin_submissions", Int::class.java))
        }

        @Test fun `omitted booking channel remains unknown in storage and both public and reception views`() {
            val body =
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-09",
                    "purpose" to "leisure",
                    "representative" to person("Nguyen Thi Lan", "012345678901"),
                )
            val key = "ef".repeat(32)
            val created = call(post("$public/checkin-groups").header("Idempotency-Key", key), null, body, 201)
            assertNull(
                jdbc.queryForObject(
                    "select ota_source from guest_checkin_groups where id=?",
                    String::class.java,
                    created["groupId"].asText(),
                ),
            )
            val own = call(get("$public/checkin-groups/me"), null, groupToken = created["groupToken"].asText())
            assertTrue(own["otaSource"].isNull)
            assertTrue(own["roomPreference"].isNull)
            val reception = call(get("$staff/checkin-groups/${created["code"].asText()}"))
            assertTrue(reception["group"]["otaSource"].isNull)
            assertNull(readCheckinGroupForReception.execute("hotel-a", created["code"].asText())!!.group.otaSource)
            // Explicit null and omission are one request; retrying does not invent another group or channel.
            val retried = call(post("$public/checkin-groups").header("Idempotency-Key", key), null, body + ("otaSource" to null), 201)
            assertEquals(created, retried)
            assertEquals(
                1,
                jdbc.queryForObject("select count(*) from guest_checkin_groups where accommodation_id='hotel-a'", Int::class.java),
            )
            failure(
                post("$public/checkin-groups").header("Idempotency-Key", key),
                409,
                "GUEST_IDEMPOTENCY_CONFLICT",
                null,
                body + ("otaSource" to "agoda"),
            )
        }

        @Test fun `an explicit unknown channel accepts JSON null but supplied invalid channels and missing purpose still fail`() {
            val body =
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-09",
                    "purpose" to "business",
                    "otaSource" to null,
                    "representative" to person("Nguyen Thi Lan", "012345678901"),
                )
            val created = call(post("$public/checkin-groups"), null, body, 201)
            val own = call(get("$public/checkin-groups/me"), null, groupToken = created["groupToken"].asText())
            assertTrue(own["otaSource"].isNull)
            for (value in listOf("", " ", "unsupported", "AGODA", 42)) {
                val error = failure(post("$public/checkin-groups"), 400, "GUEST_INVALID_INPUT", null, body + ("otaSource" to value))
                assertEquals("otaSource", error["params"]["field"].asText())
            }
            val error = failure(post("$public/checkin-groups"), 400, "GUEST_INVALID_INPUT", null, body - "purpose")
            assertEquals("purpose", error["params"]["field"].asText())
        }

        @Test fun `concurrent public submissions with one retry key commit one group`() {
            val pool =
                java.util.concurrent.Executors
                    .newFixedThreadPool(2)
            try {
                val requests = List(2) { java.util.concurrent.Callable { createGroup(requestKey = "cd".repeat(32)) } }
                val results = pool.invokeAll(requests).map { it.get(10, java.util.concurrent.TimeUnit.SECONDS) }
                assertEquals(results[0], results[1])
                assertEquals(1, jdbc.queryForObject("select count(*) from guest_checkin_submissions", Int::class.java))
                assertEquals(
                    1,
                    jdbc.queryForObject("select count(*) from guest_checkin_groups where accommodation_id='hotel-a'", Int::class.java),
                )
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `staff API authenticates authorizes and isolates accommodations`() {
            assertEquals(401, send(get("$staff/guests"), null).status)
            val limited = login("STAFF", "limited@example.test", "hotel-a")
            call(get("$staff/guests"), limited)
            failure(post("$staff/guests"), 403, "GUEST_FORBIDDEN", limited, mapOf("fullName" to "Tran Van Binh"))
            failure(get("$staff/checkin-groups/ABC123"), 403, "GUEST_FORBIDDEN", limited)
            failure(get("$staff/identities/missing"), 403, "GUEST_FORBIDDEN", limited)

            val ownerB = login("OWNER", "owner-b@example.test", null)
            val foreign = call(post("/api/guest/accommodations/hotel-b/guests"), ownerB, mapOf("fullName" to "Le Van Cuong"), 201)
            failure(get("/api/guest/accommodations/hotel-b/guests"), 404, "GUEST_NOT_FOUND")
            failure(get("$staff/guests/${foreign["id"].asText()}"), 404, "GUEST_NOT_FOUND")
            assertEquals(0, call(get("$staff/guests"))["items"].size())

            val group = createGroup(accommodation = "hotel-b")
            failure(get("$staff/checkin-groups/${group["code"].asText()}"), 404, "GUEST_NOT_FOUND")
            failure(get("$public/checkin-groups/me"), 401, "GUEST_UNAUTHENTICATED", null, groupToken = group["groupToken"].asText())
        }

        @Test fun `reception reads the pre-check-in link of its accommodation`() {
            val link = call(get("$staff/checkin-link"))
            assertEquals("https://guest.example.test/checkin?accommodation=hotel-a", link["url"].asText())
            assertFalse(link.has("qrPngBase64"))
            assertEquals(link, call(get("$staff/checkin-link"), login("STAFF", "staff@example.test", "hotel-a")))
            failure(get("$staff/checkin-link"), 403, "GUEST_FORBIDDEN", login("STAFF", "limited@example.test", "hotel-a"))
            assertEquals(401, send(get("$staff/checkin-link"), null).status)
            failure(get("/api/guest/accommodations/hotel-b/checkin-link"), 404, "GUEST_NOT_FOUND")
        }

        @Test fun `guest profiles get yearly codes validate input and reject duplicates`() {
            val staffToken = login("STAFF", "staff@example.test", "hotel-a")
            val first =
                call(
                    post("$staff/guests"),
                    staffToken,
                    mapOf(
                        "fullName" to " Tran  Van Binh ",
                        "phone" to "0901 234 567",
                        "email" to "Binh@Example.com",
                        "tags" to listOf("vip"),
                    ),
                    201,
                )
            assertEquals("G26-0001", first["code"].asText())
            assertEquals("Tran Van Binh", first["fullName"].asText())
            assertEquals("0901234567", first["phone"].asText())
            assertEquals("binh@example.com", first["email"].asText())
            assertEquals("DIRECT", first["source"].asText())
            assertEquals("VIP", first["tags"][0].asText())
            val second = call(post("$staff/guests"), staffToken, mapOf("fullName" to "Pham Thi Hoa", "source" to "AGODA"), 201)
            assertEquals("G26-0002", second["code"].asText())

            val phone = failure(post("$staff/guests"), 409, "GUEST_DUPLICATE", body = mapOf("fullName" to "Other", "phone" to "0901234567"))
            assertEquals("phone", phone["params"]["field"].asText())
            val email =
                failure(
                    post("$staff/guests"),
                    409,
                    "GUEST_DUPLICATE",
                    body =
                        mapOf(
                            "fullName" to "Other",
                            "email" to "BINH@example.com",
                        ),
                )
            assertEquals("email", email["params"]["field"].asText())
            assertEquals(
                "source",
                failure(
                    post("$staff/guests"),
                    400,
                    "GUEST_INVALID_INPUT",
                    body = mapOf("fullName" to "Other", "source" to "TIKTOK"),
                )["params"]["field"]
                    .asText(),
            )
            assertEquals(
                "stay_purpose",
                failure(
                    post("$staff/guests"),
                    400,
                    "GUEST_INVALID_INPUT",
                    body = mapOf("fullName" to "Other", "stay_purpose" to "x"),
                )["params"]["field"]
                    .asText(),
            )
            failure(post("$staff/guests"), 400, "GUEST_INVALID_INPUT", body = "{")
            assertEquals("page", failure(get("$staff/guests?page=abc"), 400, "GUEST_INVALID_INPUT")["params"]["field"].asText())

            val found = call(get("$staff/guests?q=binh"))
            assertEquals(listOf("G26-0001"), found["items"].map { it["code"].asText() })
            assertEquals(1, call(get("$staff/guests?source=AGODA"))["items"].size())
            assertEquals(1, call(get("$staff/guests?tag=VIP"))["items"].size())
            val paged = call(get("$staff/guests?size=1"))
            assertTrue(paged["hasNext"].asBoolean())

            val id = first["id"].asText()
            val updated =
                call(patch("$staff/guests/$id"), staffToken, mapOf("phone" to null, "note" to "Late arrival", "isActive" to false))
            assertTrue(updated["phone"].isNull)
            assertEquals("Late arrival", updated["note"].asText())
            assertFalse(updated["isActive"].asBoolean())
            assertEquals("binh@example.com", updated["email"].asText())
            failure(patch("$staff/guests/${second["id"].asText()}"), 409, "GUEST_DUPLICATE", body = mapOf("email" to "binh@example.com"))
            failure(patch("$staff/guests/$id"), 400, "GUEST_INVALID_INPUT", body = mapOf("source" to null))
            failure(get("$staff/guests/missing"), 404, "GUEST_NOT_FOUND")
        }

        @Test fun `the public declaration options name the open hotel the link declares to`() {
            val options = call(get("$public/checkin-groups/options"), null)
            assertEquals("hotel-a", options["accommodationName"].asText())
            assertEquals("2026-09-06", options["today"].asText())
            jdbc.update("update accommodations set deleted_at = now() where id = 'hotel-b'")
            failure(get("/api/guest/public/accommodations/hotel-b/checkin-groups/options"), 404, "GUEST_NOT_FOUND", null)
        }

        @Test fun `public dated room options expose aggregate counts only for native inventory`() {
            for (hotel in listOf("hotel-a", "hotel-b")) {
                jdbc.update(
                    "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children," +
                        "created_at,updated_at) values (?,?,'STD','Standard',1,0,2,1,now(),now())",
                    "type-$hotel",
                    hotel,
                )
            }
            val query = "$public/checkin-groups/options?checkInDate=2026-09-07&checkOutDate=2026-09-09"
            val externalOptions = call(get(query), null)
            assertFalse(externalOptions["asksGroupPayment"].asBoolean())
            val external = externalOptions["roomTypes"].single()
            assertEquals("type-hotel-a", external["id"].asText())
            assertTrue(external["availableCount"].isNull)
            assertFalse(external.has("roomId"))
            jdbc.update("update accommodations set pms_profile_id = 'StayFlow' where id = 'hotel-a'")
            val nativeOptions = call(get(query), null)
            assertTrue(nativeOptions["asksGroupPayment"].asBoolean())
            val native = nativeOptions["roomTypes"].single()
            assertEquals(0, native["availableCount"].asInt())
            assertEquals("type-hotel-a", native["id"].asText())
            jdbc.update("update accommodations set status = 'suspended' where id = 'hotel-a'")
            failure(get(query), 404, "GUEST_NOT_FOUND", null)
        }

        @Test fun `an external hotel holds no money so a group cannot declare how it pays there`() {
            val companions = listOf(person("Tran Van Minh", "012345678902"))
            val refused = createGroup(members = companions, paymentMode = "SEPARATE", expected = 400)
            assertEquals("paymentMode", refused["params"]["field"].asText(), refused.toString())
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_checkin_groups", Long::class.java))
            jdbc.update("update accommodations set pms_profile_id = 'StayFlow' where id = 'hotel-a'")
            createGroup(members = companions, paymentMode = "SEPARATE")
            assertEquals(
                "SEPARATE",
                jdbc.queryForObject("select payment_mode from guest_checkin_groups", String::class.java),
            )
        }

        @Test fun `public room options reject malformed incomplete or reversed date ranges`() {
            for ((query, field) in listOf(
                "checkInDate=2026-02-30&checkOutDate=2026-09-09" to "checkInDate",
                "checkInDate=2026-09-07" to "checkOutDate",
                "checkInDate=2026-09-07&checkOutDate=2026-09-07" to "checkOutDate",
                "checkInDate=2026-09-05&checkOutDate=2026-09-09" to "checkInDate",
            )) {
                val error = failure(get("$public/checkin-groups/options?$query"), 400, "GUEST_INVALID_INPUT", null)
                assertEquals(field, error["params"]["field"].asText())
            }
        }

        @Test fun `minor and newborn representatives persist while a future birth date remains invalid`() {
            for ((birth, number, ageGroup) in listOf(
                Triple("2026-09-06", null, "CHILD"),
                Triple("2015-01-01", null, "CHILD"),
                Triple("2010-01-01", "001110012345", "ADULT"),
            )) {
                val created = createGroup(representative = person("Synthetic Citizen", number, birth))
                val saved = call(get("$public/checkin-groups/me"), null, groupToken = created["groupToken"].asText())
                val representative = saved["people"].single()
                assertEquals("REPRESENTATIVE", representative["role"].asText())
                assertEquals(birth, representative["person"]["dateOfBirth"].asText())
                // The room-capacity age band is independent of adulthood for declaration.
                assertEquals(ageGroup, representative["ageGroup"].asText())
            }
            val future =
                failure(
                    post("$public/checkin-groups"),
                    400,
                    "GUEST_INVALID_INPUT",
                    null,
                    mapOf(
                        "checkInDate" to "2026-09-07",
                        "checkOutDate" to "2026-09-09",
                        "purpose" to "leisure",
                        "otaSource" to "not_online",
                        "representative" to person("Synthetic Citizen", null, "2026-09-07"),
                    ),
                )
            assertEquals("representative.dateOfBirth", future["params"]["field"].asText())
        }

        @Test fun `other purpose detail is required sealed inherited by members replayed and preserved on correction`() {
            val body =
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-09",
                    "purpose" to "other",
                    "otaSource" to "not_online",
                    "representative" to person("Synthetic Citizen", "001190012345"),
                    "members" to listOf(person("Synthetic Member", null, "2026-09-06")),
                )
            for (detail in listOf(null, "  ", "a".repeat(501))) {
                val error = failure(post("$public/checkin-groups"), 400, "GUEST_INVALID_INPUT", null, body + ("purposeDetail" to detail))
                assertEquals("purposeDetail", error["params"]["field"].asText())
            }
            val requestKey = "b".repeat(64)
            val request = body + ("purposeDetail" to "  Tham gia   sự kiện cộng đồng  ")
            val created = call(post("$public/checkin-groups").header("Idempotency-Key", requestKey), null, request, 201)
            assertEquals(created, call(post("$public/checkin-groups").header("Idempotency-Key", requestKey), null, request, 201))
            failure(
                post("$public/checkin-groups").header("Idempotency-Key", requestKey),
                409,
                "GUEST_IDEMPOTENCY_CONFLICT",
                null,
                request + ("purposeDetail" to "Một lý do khác"),
            )
            val saved = call(get("$public/checkin-groups/me"), null, groupToken = created["groupToken"].asText())
            saved["people"].forEach { identity ->
                assertEquals("other", identity["person"]["stayPurpose"].asText())
                assertEquals("Tham gia sự kiện cộng đồng", identity["person"]["stayPurposeDetail"].asText())
            }
            val id = saved["people"][0]["id"].asText()
            val ciphertext = jdbc.queryForObject("select ciphertext from guest_sensitive where common_id=?", String::class.java, id)
            assertFalse(String(Base64.getDecoder().decode(ciphertext)).contains("sự kiện"))
            val corrected = call(put("$staff/identities/$id/declaration"), body = person("Synthetic Corrected", "001190012345"))
            assertEquals("Tham gia sự kiện cộng đồng", corrected["person"]["stayPurposeDetail"].asText())
            val revised =
                call(
                    put("$staff/identities/$id/declaration"),
                    body =
                        person("Synthetic Corrected", "001190012345") + ("stayPurposeDetail" to "Lý do đã xác minh"),
                )
            assertEquals("Lý do đã xác minh", revised["person"]["stayPurposeDetail"].asText())
            assertEquals("other", revised["person"]["stayPurpose"].asText())
        }

        @Test fun `every current declaration purpose and citizen document type round trips through the public API`() {
            val documents =
                listOf(
                    "cccd" to "001190012345",
                    "cmnd" to "123456789",
                    "driving_license" to "DL/123",
                    "passport" to "C1234567",
                    "birth_certificate" to "01/KS",
                    "health_insurance" to "DN1234567890123",
                    "personal_identifier_notice" to "001126012345",
                )
            val purposes =
                listOf(
                    "leisure",
                    "business",
                    "study",
                    "visiting",
                    "conference",
                    "visiting_relatives",
                    "charity",
                    "international_organization",
                    "marriage",
                    "consulate",
                    "aid",
                    "embassy",
                    "settlement",
                    "marketing",
                    "journalism",
                    "commerce",
                    "visa_extension",
                    "other",
                    "medical_treatment",
                    "employment",
                )
            purposes.forEachIndexed { index, purpose ->
                client = "198.51.100.${index + 1}"
                val (type, number) = documents[index % documents.size]
                val created =
                    call(
                        post("$public/checkin-groups"),
                        null,
                        mapOf(
                            "checkInDate" to "2026-09-07",
                            "checkOutDate" to "2026-09-09",
                            "purpose" to purpose,
                            "purposeDetail" to if (purpose == "other") "Tham gia sự kiện cộng đồng" else null,
                            "otaSource" to "not_online",
                            "representative" to (person("Synthetic Citizen", number) + ("documentType" to type)),
                        ),
                        201,
                    )
                val saved =
                    call(
                        get("$public/checkin-groups/me"),
                        null,
                        groupToken = created["groupToken"].asText(),
                    )
                assertEquals(purpose, saved["purpose"].asText())
                assertEquals(purpose, saved["people"].single()["person"]["stayPurpose"].asText())
                if (purpose ==
                    "other"
                ) {
                    assertEquals("Tham gia sự kiện cộng đồng", saved["people"].single()["person"]["stayPurposeDetail"].asText())
                }
                assertEquals(type, saved["people"].single()["person"]["documentType"].asText())
                assertEquals(number, saved["people"].single()["person"]["documentNumber"].asText())
            }
        }

        @Test fun `one final submission stores the whole group and hands it to reception`() {
            failure(get("$public/checkin-groups/me"), 401, "GUEST_UNAUTHENTICATED", null)
            failure(get("$public/checkin-groups/me"), 401, "GUEST_UNAUTHENTICATED", null, groupToken = "not-a-token")
            val tooFar =
                failure(
                    post("$public/checkin-groups"),
                    400,
                    "GUEST_INVALID_INPUT",
                    null,
                    mapOf(
                        "checkInDate" to "2026-09-20",
                        "checkOutDate" to "2026-09-22",
                        "purpose" to "leisure",
                        "roomPreference" to "deluxe",
                        "otaSource" to "not_online",
                        "representative" to person("Nguyen Thi Lan", "012345678901"),
                    ),
                )
            assertEquals("checkInDate", tooFar["params"]["field"].asText())
            assertEquals(7, tooFar["params"]["maxDays"].asInt())

            val created = createGroup(members = listOf(person("Tran Van Minh", "012345678902"), person("Tran Be Na", null, "2020-03-04")))
            val token = created["groupToken"].asText()
            val code = created["code"].asText()
            assertTrue(Regex("^[A-Z0-9]{6}$").matches(code))
            val stored =
                jdbc.queryForMap(
                    "select token_hash, expires_at from guest_checkin_groups where id = ?",
                    created["groupId"].asText(),
                )
            assertFalse(stored["token_hash"].toString().contains(token))
            assertEquals(Instant.parse("2026-09-09T17:00:00Z"), (stored["expires_at"] as java.sql.Timestamp).toInstant())

            val own = call(get("$public/checkin-groups/me"), null, groupToken = token)
            assertEquals("SUBMITTED", own["status"].asText())
            assertEquals(3, own["people"].size())
            assertEquals("CHILD", own["people"][2]["ageGroup"].asText())
            assertEquals("Nguyen Thi Lan", own["people"][0]["person"]["fullName"].asText())
            // G5: the guest's view carries no internal booking or guest ids.
            assertFalse(own.has("usedBookingId"))
            assertFalse(own["people"][0].has("guestId"))
            assertFalse(own["people"][0].has("bookingId"))
            val ciphertext =
                jdbc.queryForObject(
                    "select s.ciphertext from guest_sensitive s join guest_common c on c.id=s.common_id where c.checkin_group_id = ? and c.role='REPRESENTATIVE'",
                    String::class.java,
                    created["groupId"].asText(),
                )
            assertFalse(String(Base64.getDecoder().decode(ciphertext)).contains("Nguyen"))

            val reception = call(get("$staff/checkin-groups/${code.lowercase()}"))
            assertEquals(code, reception["group"]["code"].asText())
            assertFalse(reception.has("linkedGroups"))
            assertFalse(reception["group"].has("usedBookingId"))
            assertTrue(reception["group"]["people"][0].has("guestId"))
            val identityId = reception["group"]["people"][0]["id"].asText()
            val identity = call(get("$staff/identities/$identityId"))
            assertEquals("012345678901", identity["person"]["documentNumber"].asText())
            assertEquals(1990, identity["birthYear"].asInt())
            failure(
                get("/api/guest/public/accommodations/hotel-b/checkin-groups/me"),
                401,
                "GUEST_UNAUTHENTICATED",
                null,
                groupToken = token,
            )
        }

        @Test fun `public endpoints are rate limited per accommodation and client`() {
            repeat(20) { failure(post("$public/checkin-groups"), 400, "GUEST_INVALID_INPUT", null, mapOf<String, Any>()) }
            val response = send(post("$public/checkin-groups"), null, mapOf<String, Any>())
            assertEquals(429, response.status)
            assertNotNull(response.getHeader("Retry-After"))
            val body = json.readTree(response.contentAsString)
            assertEquals("GUEST_RATE_LIMITED", body["code"].asText())
            assertTrue(body["params"]["retryAfterSeconds"].asLong() in 1..600)
            client = "other-client"
            createGroup()
        }

        @Test fun `a phone or email finds a guest profile only under the same name`() {
            val lan =
                ensureGuestProfile.execute(
                    EnsureGuestProfileCommand("hotel-a", "Nguyen Thi Lan", phone = "0911111111", email = "lan@example.com"),
                )
            assertEquals(
                lan.guestId,
                ensureGuestProfile.execute(EnsureGuestProfileCommand("hotel-a", " nguyen thi LAN", email = "LAN@example.com")).guestId,
            )
            // CI-01: someone else giving Lan's phone or email at check-in gets a profile of their own, without that contact.
            val other =
                ensureGuestProfile.execute(
                    EnsureGuestProfileCommand(
                        "hotel-a",
                        "Tran Van Binh",
                        phone = "0911111111",
                        email = "lan@example.com",
                        nationality = "KR",
                    ),
                )
            assertTrue(other.created)
            assertNotEquals(lan.guestId, other.guestId)
            assertEquals(
                listOf(null, null, "KR"),
                jdbc
                    .queryForList(
                        "select phone_hash, email_hash, nationality from guests where id = ?",
                        other.guestId,
                    ).single()
                    .values
                    .toList(),
            )
            val withOwnPhone =
                ensureGuestProfile.execute(
                    EnsureGuestProfileCommand("hotel-a", "Le Van Cuong", phone = "0922222222", email = "lan@example.com"),
                )
            assertNotNull(jdbc.queryForObject("select phone_hash from guests where id = ?", String::class.java, withOwnPhone.guestId))
            assertNull(jdbc.queryForObject("select email_hash from guests where id = ?", String::class.java, withOwnPhone.guestId))
        }

        @Test fun `booking ports register stays mark groups used and schedule purge`() {
            val created = createGroup(members = listOf(person("Tran Van Minh", "012345678902")))
            val token = created["groupToken"].asText()
            val group = requireNotNull(readCheckinGroupForReception.execute("hotel-a", created["code"].asText().lowercase()))
            assertNull(readCheckinGroupForReception.execute("hotel-b", created["code"].asText()))

            val ensured = ensureGuestProfile.execute(EnsureGuestProfileCommand("hotel-a", "Nguyen Thi Lan", phone = "0911 111 111"))
            assertTrue(ensured.created)
            assertEquals(
                ensured.guestId,
                ensureGuestProfile.execute(EnsureGuestProfileCommand("hotel-a", "NGUYEN THI  LAN", phone = "0911111111")).guestId,
            )
            // B42: the booker form refuses a phone held under another name and names the existing profile.
            val taken =
                assertThrows(GuestOperationException::class.java) {
                    ensureGuestProfile.execute(
                        EnsureGuestProfileCommand("hotel-a", "Tran Van Binh", phone = "0911111111", sameNameOnPhone = true),
                    )
                }
            assertEquals("GUEST_PROFILE_PHONE_TAKEN", taken.code)
            assertEquals(mapOf("field" to "phone", "guestId" to ensured.guestId, "guestName" to "Nguyen Thi Lan"), taken.params)
            assertEquals(
                ensured.guestId,
                ensureGuestProfile
                    .execute(EnsureGuestProfileCommand("hotel-a", "  nguyen  THI lan ", phone = "0911111111", sameNameOnPhone = true))
                    .guestId,
            )
            assertEquals(
                listOf("Nguyen Thi Lan"),
                readGuestSummaries.execute("hotel-a", listOf(ensured.guestId, "missing")).map { it.fullName },
            )
            assertEquals(emptyList<Any>(), readGuestSummaries.execute("hotel-b", listOf(ensured.guestId)))

            booking("booking-1", ensured.guestId)

            fun stay(
                identity: com.diid.stayflow.guest.application.result.IdentityResult,
                guestId: String? = null,
            ) = StayPersonInput(
                identity.role,
                PersonInput(
                    fullName = identity.person!!.fullName,
                    dateOfBirth = identity.person!!.dateOfBirth.toString(),
                    documentType = identity.person!!.documentType,
                    documentNumber = identity.person!!.documentNumber,
                    address = identity.person!!.address,
                    gender = identity.gender,
                    nationality = identity.nationality,
                ),
                identityId = identity.id,
                guestId = guestId,
            )
            val command =
                RegisterStayIdentitiesCommand(
                    "hotel-a",
                    "booking-1",
                    listOf(stay(group.group.people[0], ensured.guestId), stay(group.group.people[1])),
                )
            val nationality = { id: String ->
                jdbc.queryForObject("select nationality from guests where id = ?", String::class.java, id)
            }
            assertNull(nationality(ensured.guestId))
            val registered = registerStayIdentities.execute(command)
            assertEquals(group.group.people.map { it.id }, registered.map { it.identityId })
            assertEquals(ensured.guestId, registered[0].guestId)
            // R6-web-06: the booker profile takes the nationality of the checked-in person linked to it, never overwriting.
            assertEquals("VN", nationality(ensured.guestId))
            jdbc.update("update guests set nationality = 'KR' where id = ?", ensured.guestId)
            registerStayIdentities.execute(command)
            assertEquals("KR", nationality(ensured.guestId))
            jdbc.update("update guests set nationality = 'VN' where id = ?", ensured.guestId)
            assertEquals(registered, registerStayIdentities.execute(command))
            val invalid =
                assertThrows(GuestOperationException::class.java) {
                    registerStayIdentities.execute(command.copy(people = listOf(command.people[0].copy(role = "representative"))))
                }
            assertEquals("people[0].role", invalid.params["field"])

            jdbc.update(
                "insert into reservations(stay_kind,id, accommodation_id, booking_id, expires_at, status) values ('BOOKING','guest-port-reservation','hotel-a','booking-1',now()+interval '1 day','PENDING')",
            )
            jdbc.update("update guest_common set reservation_id='guest-port-reservation' where booking_id='booking-1'")
            markCheckinGroupUsed.execute(MarkCheckinGroupUsedCommand("hotel-a", group.group.id))
            markCheckinGroupUsed.execute(MarkCheckinGroupUsedCommand("hotel-a", group.group.id))
            // G4: a used group's browser token is revoked like an expired one; the documents stay with the front desk.
            failure(get("$public/checkin-groups/me"), 401, "GUEST_UNAUTHENTICATED", null, groupToken = token)
            assertNull(jdbc.queryForObject("select token_hash from guest_checkin_groups where id = ?", String::class.java, group.group.id))

            val recognized = recognizeReturningGuest.execute(RecognizeGuestQuery("hotel-a", "CCCD", " 0123 4567 8901 "))
            assertEquals(ensured.guestId, recognized)

            val checkedOut = START.plus(Duration.ofDays(2))
            jdbc.update(
                "update bookings set status = 'CHECKED_OUT', checked_out_at = ? where id = 'booking-1'",
                java.sql.Timestamp.from(checkedOut),
            )
            assertEquals(2, scheduleIdentityPurge.execute(ScheduleIdentityPurgeCommand("hotel-a", "booking-1", checkedOut)))
            assertEquals(3, jdbc.queryForObject("select count(*) from guest_sensitive", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_common where purged_at is not null", Int::class.java))
            // B31: the default guest.identity_retention keeps the stay's data 24 hours after checkout.
            clock.now = checkedOut.plus(Duration.ofHours(24)).minusSeconds(1)
            assertEquals(0L, purge.overdue())
            assertEquals(0, purge.execute())
            clock.now = checkedOut.plus(Duration.ofHours(24))
            assertEquals(3L, purge.overdue())
            assertEquals(3, purge.execute())
            assertEquals(0L, purge.overdue())
            val row =
                jdbc.queryForMap(
                    "select key_id, nonce, ciphertext, purged_at, identity_hash, gender, birth_year, nationality from guest_common c left join guest_sensitive s on s.common_id=c.id where c.id = ?",
                    registered[0].identityId,
                )
            assertNull(row["key_id"])
            assertNull(row["nonce"])
            assertNull(row["ciphertext"])
            assertNotNull(row["purged_at"])
            assertNull(row["identity_hash"])
            assertEquals("female", row["gender"])
            assertEquals(1990, row["birth_year"])
            assertEquals("VN", row["nationality"])
            owner = login("OWNER", "owner-a@example.test", null)
            failure(get("$staff/identities/${registered[0].identityId}"), 410, "GUEST_IDENTITY_PURGED")
            val purged =
                assertThrows(GuestOperationException::class.java) {
                    registerStayIdentities.execute(command.copy(people = listOf(command.people[0])))
                }
            assertEquals("GUEST_IDENTITY_PURGED", purged.code)
        }

        @Test fun `purge expires unused groups revokes their token and removes personal data`() {
            val created = createGroup()
            val token = created["groupToken"].asText()
            clock.now = Instant.parse("2026-09-09T17:00:00Z")
            assertEquals(1, purge.execute())
            val row = jdbc.queryForMap("select status, token_hash from guest_checkin_groups where id = ?", created["groupId"].asText())
            assertEquals("EXPIRED", row["status"])
            assertNull(row["token_hash"])
            assertEquals(
                1,
                jdbc.queryForObject(
                    "select count(*) from guest_common c left join guest_sensitive s on s.common_id=c.id where checkin_group_id = ? and purged_at is not null and ciphertext is null",
                    Int::class.java,
                    created["groupId"].asText(),
                ),
            )
            failure(get("$public/checkin-groups/me"), 401, "GUEST_UNAUTHENTICATED", null, groupToken = token)
            assertEquals(0, purge.execute())
        }

        @Test fun `invalid member rolls back the final group and a single person is already submitted`() {
            val before = jdbc.queryForObject("select count(*) from guest_checkin_groups", Int::class.java)
            val body =
                mapOf(
                    "checkInDate" to "2026-09-07",
                    "checkOutDate" to "2026-09-09",
                    "purpose" to "leisure",
                    "roomPreference" to "standard",
                    "otaSource" to "not_online",
                    "representative" to person("Nguyen Thi Lan", "012345678901"),
                    "members" to listOf(person("Invalid 123", "012345678902")),
                )
            failure(post("$public/checkin-groups"), 400, "GUEST_INVALID_INPUT", null, body)
            failure(
                post("$public/checkin-groups"),
                400,
                "GUEST_INVALID_INPUT",
                null,
                body + ("members" to List(51) { person("Tran Van Minh", null, "2020-03-04") }),
            )
            assertEquals(before, jdbc.queryForObject("select count(*) from guest_checkin_groups", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_common", Int::class.java))
            val created = createGroup()
            val own = call(get("$public/checkin-groups/me"), null, groupToken = created["groupToken"].asText())
            assertEquals("SUBMITTED", own["status"].asText())
            assertEquals(1, own["people"].size())
            assertFalse(own["people"][0].has("reservationId"))
            val removed = send(put("$public/checkin-groups/me/people"), null, mapOf("people" to emptyList<Any>()))
            assertTrue(removed.status in setOf(404, 405))
            assertTrue(send(post("$public/checkin-groups/me/links"), null, mapOf("targetCode" to "AB12CD")).status in setOf(404, 405))
        }

        @Test fun `explicit erasure is authorized tenant scoped idempotent and keeps common statistics`() {
            val group = createGroup()
            val reception = call(get("$staff/checkin-groups/${group["code"].asText()}"))
            val identity = reception["group"]["people"][0]["id"].asText()
            val path = "$staff/identities/$identity/sensitive"
            val delete =
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                    .delete(path)
            assertEquals(401, send(delete, null).status)
            assertEquals(403, send(delete, login("STAFF", "limited@example.test", "hotel-a")).status)
            assertEquals(
                404,
                send(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                        "/api/guest/accommodations/hotel-b/identities/$identity/sensitive",
                    ),
                    login("OWNER", "owner-b@example.test", null),
                ).status,
            )
            repeat(2) {
                assertEquals(
                    204,
                    send(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .delete(path),
                    ).status,
                )
            }
            assertEquals(0, jdbc.queryForObject("select count(*) from guest_sensitive where common_id=?", Int::class.java, identity))
            val common =
                jdbc.queryForMap(
                    "select gender,birth_year,nationality,identity_hash,purged_at from guest_common where id=?",
                    identity,
                )
            assertEquals("female", common["gender"])
            assertEquals(1990, common["birth_year"])
            assertNull(common["identity_hash"])
            assertNotNull(common["purged_at"])
            assertNull(jdbc.queryForObject("select anonymised_at from guest_common where id=?", java.sql.Timestamp::class.java, identity))
            failure(get("$staff/identities/$identity"), 410, "GUEST_IDENTITY_PURGED")
            // No booking needed the row, so the erasure was a real deletion, audited once with that outcome.
            assertEquals(
                listOf("purged"),
                jdbc.queryForList(
                    "select details ->> 'outcome' from hotel_audit_events where action_code='guest.identity_deleted' and target_id=?",
                    String::class.java,
                    identity,
                ),
            )
        }

        private fun admittedIdentity(): Pair<String, String> {
            val profile = ensureGuestProfile.execute(EnsureGuestProfileCommand("hotel-a", "Nguyen Thi Lan", phone = "0911111111"))
            booking("correction-booking", profile.guestId)
            val group = createGroup()
            val id = call(get("$staff/checkin-groups/${group["code"].asText()}"))["group"]["people"][0]["id"].asText()
            jdbc.update(
                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('cf','hotel-a','CF','Floor',now(),now())",
            )
            jdbc.update(
                "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) " +
                    "values ('cs','hotel-a','OCCUPIED','Occupied',now(),now())",
            )
            jdbc.update(
                "insert into room_types(id,accommodation_id,code,name,standard_adult,standard_children," +
                    "max_adult,max_children,created_at,updated_at) " +
                    "values ('ct','hotel-a','CT','Type',1,0,2,0,now(),now())",
            )
            jdbc.update(
                "insert into rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at) " +
                    "values ('correction-room','hotel-a','101','ct','cf','cs',now(),now())",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,room_id,code,checked_in_at,expires_at,status) " +
                    "values ('BOOKING','correction-stay','hotel-a','correction-booking','correction-room','CORRECT1',now()," +
                    "now()+interval '1 day','IN_HOUSE')",
            )
            jdbc.update(
                "update guest_common set booking_id='correction-booking',reservation_id='correction-stay',guest_id=? where id=?",
                profile.guestId,
                id,
            )
            return id to profile.guestId
        }

        private fun correction(
            number: String = "040205003191",
            name: String = "Nguyen Thi Lan",
            reason: String = "Khach yeu cau doi chieu lai",
        ) = mapOf("person" to (person(name, number) + ("documentType" to "cccd")), "reason" to reason)

        @Test fun `correction updates its linked profile and hash with value-free audit and unchanged DiFlow`() {
            val (id, profile) = admittedIdentity()
            val groupBefore =
                jdbc.queryForMap(
                    "select g.* from guest_checkin_groups g join guest_common c on c.checkin_group_id=g.id where c.id=?",
                    id,
                )
            val events = jdbc.queryForList("select * from diflow_outbox")
            val other = ensureGuestProfile.execute(EnsureGuestProfileCommand("hotel-a", "Tran Van Minh", phone = "0922222222"))
            val before = jdbc.queryForMap("select reservation_id,booking_id,guest_id,purge_after from guest_common where id=?", id)
            val corrected = call(put("$staff/identities/$id/correction"), body = correction(name = "Nguyen Thi Mai"))
            assertEquals("040205003191", corrected["person"]["documentNumber"].asText())
            assertEquals("Nguyen Thi Mai", readGuestSummaries.execute("hotel-a", listOf(profile)).single().fullName)
            assertEquals("Tran Van Minh", readGuestSummaries.execute("hotel-a", listOf(other.guestId)).single().fullName)
            assertEquals(before, jdbc.queryForMap("select reservation_id,booking_id,guest_id,purge_after from guest_common where id=?", id))
            assertEquals(
                groupBefore,
                jdbc.queryForMap("select g.* from guest_checkin_groups g join guest_common c on c.checkin_group_id=g.id where c.id=?", id),
            )
            assertEquals(events, jdbc.queryForList("select * from diflow_outbox"))
            val event =
                jdbc.queryForMap(
                    "select actor_type,actor_id,occurred_at,changes::text,details::text,reason from hotel_audit_events where action_code='guest.identity_corrected' and target_id=?",
                    id,
                )
            assertEquals("OWNER", event["actor_type"])
            assertEquals("owner-a", event["actor_id"])
            assertNotNull(event["occurred_at"])
            assertEquals("Khach yeu cau doi chieu lai", event["reason"])
            assertEquals(
                setOf("fullName", "documentNumber"),
                json.readTree(event["details"] as String)["changedFields"].map { it.asText() }.toSet(),
            )
            assertEquals("{}", event["changes"])
            for (value in listOf("012345678901", "040205003191", "Nguyen Thi Lan", "Nguyen Thi Mai", "12 Tran Phu")) {
                assertFalse((event["details"] as String).contains(value))
            }
            assertNull(recognizeReturningGuest.execute(RecognizeGuestQuery("hotel-a", "cccd", "012345678901")))
            assertEquals(profile, recognizeReturningGuest.execute(RecognizeGuestQuery("hotel-a", "cccd", "040205003191")))
            // Registration of the corrected document still recognizes this already-bound identity.
            val reused =
                registerStayIdentities.execute(
                    RegisterStayIdentitiesCommand(
                        "hotel-a",
                        "correction-booking",
                        listOf(
                            StayPersonInput(
                                "REPRESENTATIVE",
                                PersonInput(
                                    "Nguyen Thi Mai",
                                    "1990-01-02",
                                    "cccd",
                                    "040205003191",
                                    address = "12 Tran Phu, Da Nang",
                                    nationality = "VN",
                                ),
                            ),
                        ),
                    ),
                )
            assertEquals(id, reused.single().identityId)
            assertEquals(profile, reused.single().guestId)
        }

        @Test fun `external hotel correction works after checkout until purge`() {
            val (id, _) = admittedIdentity()
            val now = java.sql.Timestamp.from(clock.instant())
            jdbc.update("update bookings set status='CHECKED_OUT',checked_out_at=? where id='correction-booking'", now)
            jdbc.update(
                "update reservations set status='CHECKED_OUT',checkout_finalized_at=?,expires_at=? where id='correction-stay'",
                now,
                now,
            )
            scheduleIdentityPurge.execute(ScheduleIdentityPurgeCommand("hotel-a", "correction-booking", clock.instant()))
            val due = jdbc.queryForObject("select purge_after from guest_common where id=?", java.sql.Timestamp::class.java, id)
            assertEquals(clock.instant().plusSeconds(24 * 3600), due!!.toInstant())
            assertEquals(
                "040205003191",
                call(put("$staff/identities/$id/correction"), body = correction())["person"]["documentNumber"].asText(),
            )
            assertEquals(due, jdbc.queryForObject("select purge_after from guest_common where id=?", java.sql.Timestamp::class.java, id))
            assertEquals(
                "EXTERNAL",
                jdbc.queryForObject("select pms_profile_id from accommodations where id='hotel-a'", String::class.java),
            )
            clock.now = due.toInstant()
            assertTrue(purge.execute() > 0)
            owner = login("OWNER", "owner-a@example.test", null)
            failure(put("$staff/identities/$id/correction"), 410, "GUEST_IDENTITY_PURGED", body = correction())
        }

        @Test fun `identity correction requires permission tenant reason and existing PersonRules`() {
            val (id, _) = admittedIdentity()
            val path = "$staff/identities/$id/correction"
            failure(put(path), 401, "AUTHENTICATION_FAILED", token = null, body = correction())
            val limited = login("STAFF", "limited@example.test", "hotel-a")
            failure(put(path), 403, "GUEST_FORBIDDEN", token = limited, body = correction())
            failure(
                put("/api/guest/accommodations/hotel-b/identities/$id/correction"),
                404,
                "GUEST_NOT_FOUND",
                token = login("OWNER", "owner-b@example.test", null),
                body = correction(),
            )
            for (reason in listOf("", " ", "a".repeat(201))) {
                val error = failure(put(path), 400, "GUEST_INVALID_INPUT", body = correction(reason = reason))
                assertEquals("reason", error["params"]["field"].asText())
            }
            failure(put(path), 400, "GUEST_INVALID_INPUT", body = correction(number = "bad"))
            failure(put(path), 400, "GUEST_INVALID_INPUT", body = correction() + ("oldValue" to "forbidden"))
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from hotel_audit_events where action_code='guest.identity_corrected'",
                    Int::class.java,
                ),
            )
            // A grant holder edits without another password or action OTP.
            val staffToken = login("STAFF", "staff@example.test", "hotel-a")
            call(put(path), staffToken, correction(reason = "a".repeat(200)))
        }

        @Test fun `document conflict stays scoped to the booking and rolls back correction and audit`() {
            val (id, _) = admittedIdentity()
            val other =
                registerStayIdentities.execute(
                    RegisterStayIdentitiesCommand(
                        "hotel-a",
                        "correction-booking",
                        listOf(
                            StayPersonInput(
                                "MEMBER",
                                PersonInput(
                                    "Tran Van Minh",
                                    "1990-01-02",
                                    "cccd",
                                    "040205003191",
                                    address = "12 Tran Phu, Da Nang",
                                    nationality = "VN",
                                ),
                            ),
                        ),
                    ),
                )
            failure(put("$staff/identities/$id/correction"), 409, "GUEST_CONFLICT", body = correction())
            assertEquals("012345678901", call(get("$staff/identities/$id"))["person"]["documentNumber"].asText())
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from hotel_audit_events where action_code='guest.identity_corrected'",
                    Int::class.java,
                ),
            )
            jdbc.update("update guest_common set booking_id=null where id=?", other.single().identityId)
            call(put("$staff/identities/$id/correction"), body = correction())
        }

        @Test fun `only explicit authorized HTTP views audit once`() {
            val (id, _) = admittedIdentity()
            val count = {
                jdbc.queryForObject(
                    "select count(*) from hotel_audit_events where action_code='guest.identity_viewed' and target_id=?",
                    Int::class.java,
                    id,
                )
            }
            val query =
                com.diid.stayflow.guest.application.query
                    .GuestIdentityQuery("hotel-a", id)
            val context =
                org.springframework.security.core.context.SecurityContextHolder
                    .getContext()
            context.authentication =
                org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                    com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                        "OWNER",
                        "owner-a",
                        null,
                        null,
                        emptySet(),
                        emptySet(),
                    ),
                    null,
                    emptyList(),
                )
            try {
                identityReader.execute(query)
            } finally {
                org.springframework.security.core.context.SecurityContextHolder
                    .clearContext()
            }
            assertEquals(0, count())
            call(get("$staff/identities/$id"))
            assertEquals(1, count())
            failure(get("$staff/identities/$id"), 403, "GUEST_FORBIDDEN", token = login("STAFF", "limited@example.test", "hotel-a"))
            assertEquals(1, count())
            call(get("$staff/identities/$id"))
            assertEquals(2, count())
        }

        @Test fun `mobile handoff reaches only the authenticated extension and does not expose personal fields in SSE`() {
            val group = createGroup()
            val body = mapOf("code" to group["code"].asText().lowercase())
            val route = "$staff/checkin-handoffs"
            assertEquals(401, send(post(route), null, body).status)
            val limited = login("STAFF", "limited@example.test", "hotel-a")
            assertEquals(403, send(post(route), limited, body).status)
            assertEquals(403, send(get("$route/stream").accept(MediaType.TEXT_EVENT_STREAM), limited).status)
            failure(post(route), 503, "GUEST_CHECKIN_DESK_OFFLINE", body = body)
            val stream = mvc.perform(get("$route/stream").header("Authorization", "Bearer $owner")).andReturn()
            try {
                assertTrue(stream.request.isAsyncStarted)
                assertEquals("no", stream.response.getHeader("X-Accel-Buffering"))
                val sent = call(post(route), body = body, expected = 202)
                assertEquals(group["groupId"].asText(), sent["groupId"].asText())
                val events = stream.response.contentAsString
                assertTrue(events.contains("event:ready"))
                assertTrue(events.contains("event:checkin-group"))
                assertTrue(events.contains(sent["id"].asText()))
                assertFalse(events.contains("Nguyen"))
                assertFalse(events.contains("documentNumber"))
                assertFalse(events.contains("groupToken"))
                failure(post(route), 400, "GUEST_INVALID_INPUT", body = body + ("unexpected" to true))
                failure(post(route), 400, "GUEST_INVALID_INPUT", body = mapOf("code" to "too-long"))
                failure(post(route), 404, "GUEST_NOT_FOUND", body = mapOf("code" to "ZZZZZ9"))
            } finally {
                stream.request.asyncContext?.complete()
            }
        }
    }
