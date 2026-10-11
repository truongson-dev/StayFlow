package com.diid.stayflow.staff

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.staff.application.command.StartOrResumeWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.ExpireDueWorkShiftsUseCase
import com.diid.stayflow.staff.application.port.inbound.StartOrResumeWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.result.StaffContextException
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.exception.missing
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
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest(properties = ["staff.work-shift.expiry-enabled=false"])
@AutoConfigureMockMvc
@Import(StaffPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class StaffPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val authorization: TestAuthorization,
        private val expiry: ExpireDueWorkShiftsUseCase,
        private val starts: StartOrResumeWorkShiftUseCase,
    ) {
        companion object {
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
            }
        }

        class TestClock : Clock() {
            @Volatile var now = Instant.parse("2026-09-06T12:00:00Z")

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

        class TestAuthorization(
            private val delegate: StaffAuthorization,
        ) : StaffAuthorization {
            var failAfterInitialize = false

            override fun require(
                actor: StaffActor,
                scope: String,
                permission: String,
                lock: Boolean,
            ) = delegate.require(actor, scope, permission, lock)

            override fun preview(
                scope: String,
                roleCode: String,
            ) = delegate.preview(scope, roleCode)

            override fun initialize(
                scope: String,
                staffId: String,
                roleCode: String,
                snapshot: String,
            ) {
                delegate.initialize(scope, staffId, roleCode, snapshot)
                if (failAfterInitialize) {
                    throw StaffFailure(
                        "STAFF_INITIAL_ACCESS_FAILED",
                        StaffFailureKind.UNAVAILABLE,
                        "Simulated access persistence failure",
                    )
                }
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun staffTestClock() = TestClock()

            @Bean @Primary
            fun staffTestEmail() = TestEmail()

            @Bean @Primary
            fun staffTestAuthorization(
                @Qualifier("staffAuthorization") delegate: StaffAuthorization,
            ) = TestAuthorization(delegate)
        }

        private lateinit var owner: String
        private lateinit var manager: String
        private lateinit var operator: String
        private val base = "/api/staff/accommodations/hotel-a"

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            mail.codes.clear()
            authorization.failAfterInitialize = false
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf(
                "owner-a",
                "owner-b",
            )) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) values (?,?,?, ?,true,now(),now())",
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
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) values (?,?,?,?, 'test','active','EXTERNAL',now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                )
            }
            for (id in listOf("manager", "operator", "second")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) values (?,'hotel-a',?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    id,
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) values (?,'hotel-a',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) values (?,'hotel-a',0,now(),now())",
                    id,
                )
            }
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('manager','hotel-a','manager')")
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) select 'manager','hotel-a',code from authorization_permissions where staff_assignable=true",
            )
            jdbc.update(
                "insert into authorization_staff_delegations(staff_id,accommodation_id,permission_code) select 'manager','hotel-a',code from authorization_permissions where staff_assignable=true",
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('operator','hotel-a','staff.account.read')",
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)["accessToken"].asText()
            manager = login("STAFF", "manager@example.test", "hotel-a")["accessToken"].asText()
            operator = login("STAFF", "operator@example.test", "hotel-a")["accessToken"].asText()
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
        ): JsonNode {
            val signed = verifiedSignIn(type, email, scope)
            if (type == "STAFF") {
                val token = signed["accessToken"].asText()
                val identity = call(get("/api/authentication/me"), token)
                if (identity["roleCodes"].none { it.asText() == "manager" }) startDuty(signed)
            }
            return signed
        }

        /** Each sign-in starts after the previous code's resend cooldown, as a returning user would. */
        private fun verifiedSignIn(
            type: String,
            email: String,
            scope: String?,
            expected: Int = 200,
        ): JsonNode {
            clock.now = clock.now.plus(OtpChallengePolicy.RESEND_COOLDOWN)
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials, expected)
            if (expected != 200) return challenge
            return call(
                post("/api/authentication/otp/verify"),
                null,
                mapOf(
                    "challengeId" to challenge["challengeId"].asText(),
                    "code" to mail.codes.last(),
                ),
            )
        }

        /** Operational fixtures explicitly start or resume duty after authenticating. */
        private fun startDuty(signed: JsonNode): JsonNode {
            val token = signed["accessToken"].asText()
            val current = call(get("$base/work-shifts/current"), token)
            val body = if (current["shift"].isNull) mapOf("durationHours" to 4) else mapOf("resume" to true)
            return call(post("$base/work-shifts/current/start"), token, body)
        }

        private fun input(
            email: String = "new@example.test",
            role: String = "housekeeper",
        ) = mapOf(
            "email" to email,
            "name" to "New Staff",
            "phone" to "+84900000000",
            "password" to "correct-password-123",
            "roleCode" to role,
        )

        private fun count(
            sql: String,
            vararg args: Any,
        ) = jdbc.queryForObject(sql, Int::class.java, *args)!!

        @Test fun `custom shift HTTP contract persists exact minutes and rejects mixed duration or resume`() {
            val token = verifiedSignIn("STAFF", "second@example.test", "hotel-a")["accessToken"].asText()
            val current = call(get("$base/work-shifts/current"), token)
            assertEquals(60, current["customDuration"]["minMinutes"].asInt())
            assertEquals(720, current["customDuration"]["maxMinutes"].asInt())
            assertEquals(30, current["customDuration"]["stepMinutes"].asInt())
            val route = "$base/work-shifts/current/start"
            for (body in listOf(
                mapOf("durationMinutes" to 30),
                mapOf("durationMinutes" to 721),
                mapOf("durationMinutes" to 75),
                mapOf("durationHours" to 4, "durationMinutes" to 240),
            )) {
                assertEquals("STAFF_SHIFT_DURATION_INVALID", call(post(route), token, body, 400)["code"].asText())
            }
            assertTrue(call(get("$base/work-shifts/current"), token)["shift"].isNull)
            val started = call(post(route), token, mapOf("durationMinutes" to 390))
            val shift = started["shift"]
            assertEquals(clock.now.plusSeconds(390 * 60L), Instant.parse(shift["expectedEndAt"].asText()))
            assertTrue(started["customDuration"].isNull)
            assertEquals(shift, call(get("$base/work-shifts/current"), token)["shift"])
            assertEquals(
                "STAFF_SHIFT_RESUME_REQUIRED",
                call(post(route), token, mapOf("resume" to true, "durationMinutes" to 390), 409)["code"].asText(),
            )
            assertEquals(shift, call(post(route), token, mapOf("resume" to true))["shift"])
        }

        @Test fun `create normalizes identity and atomically initializes credentials and template snapshot`() {
            val created = call(post("$base/staff"), body = input("  NEW@EXAMPLE.TEST  ", "receptionist"), expected = 201)
            val id = created["id"].asText()
            assertEquals("new@example.test", created["email"].asText())
            assertEquals(1, count("select count(*) from auth_staff_credentials where staff_id=?", id))
            assertEquals(1, count("select count(*) from authorization_staff_access where staff_id=? and revision=1", id))
            assertEquals(
                count("select count(*) from authorization_role_template_permissions where role_code='receptionist'"),
                count("select count(*) from authorization_staff_permissions where staff_id=?", id),
            )
            assertEquals(0, count("select count(*) from authorization_staff_delegations where staff_id=?", id))
            assertEquals(1, count("select count(*) from authorization_changes where target_staff_id=?", id))
            assertEquals("AUTHENTICATED", login("STAFF", "NEW@EXAMPLE.TEST", "hotel-a")["status"].asText())
            call(post("$base/staff"), body = input("new@example.test"), expected = 409)
            assertFalse(created.has("passwordHash"))
            call(post("$base/staff"), body = input("a".repeat(65) + "@example.test"), expected = 400)
            assertEquals(0, count("select count(*) from accommodation_staffs where email=?", "a".repeat(65) + "@example.test"))
            val maximumEmail = "a".repeat(64) + "@" + "b".repeat(63) + "." + "c".repeat(63) + "." + "d".repeat(61)
            call(post("$base/staff"), body = input(maximumEmail), expected = 201)
            assertEquals("AUTHENTICATED", login("STAFF", maximumEmail, "hotel-a")["status"].asText())
            for (invalidEmail in listOf(
                ".leading@example.test",
                "double..dot@example.test",
            )) {
                call(post("$base/staff"), body = input(invalidEmail), expected = 400)
            }
        }

        @Test fun `accountant and storekeeper authenticate before explicitly starting duty`() {
            for (role in listOf("accountant", "storekeeper")) {
                val email = "$role@example.test"
                val id = call(post("$base/staff"), body = input(email, role), expected = 201)["id"].asText()
                assertEquals(
                    listOf(role),
                    jdbc.queryForList("select role_code from authorization_staff_roles where staff_id=?", String::class.java, id),
                )
                assertEquals(
                    count("select count(*) from authorization_role_template_permissions where role_code=?", role),
                    count("select count(*) from authorization_staff_permissions where staff_id=?", id),
                )
                val signed = verifiedSignIn("STAFF", email, "hotel-a")
                assertEquals("AUTHENTICATED", signed["status"].asText())
                assertEquals(0, call(get("$base/staff/on-duty").param("roleCode", role))["items"].size())
                startDuty(signed)
                val onDuty = call(get("$base/staff/on-duty").param("roleCode", role))["items"]
                assertEquals(listOf(id), onDuty.map { it["id"].asText() })
                assertEquals(listOf(id), call(get("$base/staff/roster").param("roleCode", role))["items"].map { it["id"].asText() })
            }
        }

        @Test fun `six character passwords work and invalid composition sends no manager OTP`() {
            val before = mail.codes.size
            for (password in listOf("abc12", "abcdef", "123456")) {
                call(post("$base/staff/challenge"), body = input(role = "manager") + ("password" to password), expected = 400)
            }
            assertEquals(before, mail.codes.size)
            val created = call(post("$base/staff"), body = input() + ("password" to "abc123"), expected = 201)
            assertTrue(created["id"].asText().isNotBlank())
            assertEquals(before, mail.codes.size)
        }

        @Test fun `manager creation proof binds full payload and bad OTP attempt commits`() {
            val body = input(role = "manager")
            call(post("$base/staff"), body = body, expected = 401)
            val id = call(post("$base/staff/challenge"), body = body)["challengeId"].asText()
            val proof = mapOf("challengeId" to id, "code" to mail.codes.last())
            call(
                post("$base/staff"),
                body =
                    body + proof + (
                        "code" to
                            if (mail.codes.last() ==
                                "000000"
                            ) {
                                "111111"
                            } else {
                                "000000"
                            }
                    ),
                expected = 401,
            )
            assertEquals(1, count("select attempt_count from auth_challenges where id=?", id))
            call(post("$base/staff"), body = body + proof + ("name" to "Changed"), expected = 401)
            assertEquals(0, count("select count(*) from accommodation_staffs where email='new@example.test'"))
            assertNotNull(jdbc.queryForObject("select invalidated_at from auth_challenges where id=?", java.sql.Timestamp::class.java, id))
            call(post("$base/staff"), body = body + proof, expected = 401)
            clock.now = clock.now.plusSeconds(61)
            val renewed = call(post("$base/staff/challenge"), body = body)["challengeId"].asText()
            val freshProof = mapOf("challengeId" to renewed, "code" to mail.codes.last())
            val created = call(post("$base/staff"), body = body + freshProof, expected = 201)
            assertNotNull(created["id"])
            val signed = login("STAFF", "new@example.test", "hotel-a")
            assertTrue(signed["workShift"] == null || signed["workShift"].isNull)
            call(post("$base/staff"), body = body + freshProof, expected = 401)
        }

        @Test fun `successful proof and every creation write roll back when final grant history work fails`() {
            val body = input(role = "manager")
            val challengeId = call(post("$base/staff/challenge"), body = body)["challengeId"].asText()
            val proof = mapOf("challengeId" to challengeId, "code" to mail.codes.last())
            val credentialsBefore = count("select count(*) from auth_staff_credentials")
            val rootsBefore = count("select count(*) from authorization_staff_access")
            authorization.failAfterInitialize = true
            call(post("$base/staff"), body = body + proof, expected = 503)
            assertEquals(0, count("select count(*) from accommodation_staffs where email='new@example.test'"))
            assertEquals(credentialsBefore, count("select count(*) from auth_staff_credentials"))
            assertEquals(rootsBefore, count("select count(*) from authorization_staff_access"))
            assertEquals(0, count("select count(*) from authorization_changes"))
            assertNull(
                jdbc.queryForObject("select consumed_at from auth_challenges where id=?", java.sql.Timestamp::class.java, challengeId),
            )
            authorization.failAfterInitialize = false
            call(post("$base/staff"), body = body + proof, expected = 201)
        }

        @Test fun `profile update changes login email revokes all sessions and rejects old OTP`() {
            val passwordBefore =
                jdbc.queryForObject(
                    "select i.password_hash from auth_login_identities i " +
                        "join auth_staff_credentials c on c.login_identity_id=i.id where c.staff_id='operator'",
                    String::class.java,
                )
            val grantsBefore =
                jdbc.queryForList(
                    "select permission_code from authorization_staff_permissions where staff_id='operator'",
                    String::class.java,
                )
            val otherSession = verifiedSignIn("STAFF", "operator@example.test", "hotel-a")
            val challenge =
                call(
                    post("/api/authentication/forgot-password"),
                    null,
                    mapOf(
                        "email" to "operator@example.test",
                        "accommodationId" to "hotel-a",
                    ),
                    202,
                )["challengeId"].asText()
            val code = mail.codes.last()
            val updated =
                call(
                    put("$base/staff/operator"),
                    body =
                        mapOf(
                            "name" to "  Updated Staff  ",
                            "email" to " NEW-OPERATOR@EXAMPLE.TEST ",
                            "phone" to "  +84 (90) 123.45-67  ",
                        ),
                )
            assertEquals("Updated Staff", updated["name"].asText())
            assertEquals("new-operator@example.test", updated["email"].asText())
            assertEquals("+84 (90) 123.45-67", updated["phone"].asText())
            assertTrue(updated["active"].asBoolean())
            assertEquals(
                passwordBefore,
                jdbc.queryForObject(
                    "select i.password_hash from auth_login_identities i " +
                        "join auth_staff_credentials c on c.login_identity_id=i.id where c.staff_id='operator'",
                    String::class.java,
                ),
            )
            assertEquals(
                grantsBefore,
                jdbc.queryForList(
                    "select permission_code from authorization_staff_permissions where staff_id='operator'",
                    String::class.java,
                ),
            )
            call(get("/api/authentication/me"), operator, expected = 401)
            call(get("/api/authentication/me"), otherSession["accessToken"].asText(), expected = 401)
            call(post("/api/authentication/refresh"), null, mapOf("token" to otherSession["refreshToken"].asText()), 401)
            call(
                post("/api/authentication/reset-password"),
                null,
                mapOf(
                    "challengeId" to challenge,
                    "code" to code,
                    "password" to "different-password-123",
                ),
                401,
            )
            verifiedSignIn("STAFF", "operator@example.test", "hotel-a", 401)
            assertNotNull(login("STAFF", "new-operator@example.test", "hotel-a")["accessToken"])
        }

        @Test fun `profile update denies scope and permission and rolls back invalid or duplicate contact details`() {
            val body = mapOf("name" to "Updated", "email" to "operator@example.test", "phone" to "123")
            for (target in listOf("operator", "missing")) call(put("$base/staff/$target"), operator, body, 403)
            call(put("/api/staff/accommodations/hotel-b/staff/operator"), body = body, expected = 403)
            call(put("$base/staff/missing"), body = body, expected = 404)
            call(put("$base/staff/operator"), body = body + ("email" to " SECOND@EXAMPLE.TEST "), expected = 409)
            for (bad in listOf(
                body + ("name" to " "),
                body + ("email" to "invalid"),
                body + ("phone" to "letters"),
                body + ("phone" to "x".repeat(51)),
            )) {
                call(put("$base/staff/operator"), body = bad, expected = 400)
            }
            assertEquals("operator", jdbc.queryForObject("select name from accommodation_staffs where id='operator'", String::class.java))
            call(get("/api/authentication/me"), operator)
            val updated = call(put("$base/staff/operator"), manager, body + ("email" to " OPERATOR@EXAMPLE.TEST ") + ("phone" to " "))
            assertNull(updated["phone"].takeUnless { it.isNull })
            call(get("/api/authentication/me"), operator)
            call(put("$base/staff/operator/status"), body = mapOf("active" to false))
            assertFalse(call(put("$base/staff/operator"), body = body)["active"].asBoolean())
        }

        @Test fun `suspension revokes sessions and preserves shift grants and history until expiry`() {
            val grants = count("select count(*) from authorization_staff_permissions where staff_id='operator'")
            call(put("$base/staff/operator/status"), body = mapOf("active" to false))
            call(get("/api/authentication/me"), operator, expected = 401)
            assertEquals(0, count("select count(*) from auth_refresh_sessions where subject_id='operator' and revoked_at is null"))
            assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='operator' and ended_at is null"))
            assertEquals(grants, count("select count(*) from authorization_staff_permissions where staff_id='operator'"))
            call(put("$base/staff/operator/status"), body = mapOf("active" to true))
            assertNotNull(login("STAFF", "operator@example.test", "hotel-a")["accessToken"])
        }

        @Test fun `on duty roster filters roles before paging and excludes expired ended future and inactive staff`() {
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('operator','hotel-a','receptionist'), ('second','hotel-a','housekeeper'), ('manager','hotel-a','housekeeper')",
            )
            starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", 4, false, clock.now))
            val first = call(get("$base/staff/on-duty").param("size", "1"), operator)
            assertEquals("operator", first["items"][0]["id"].asText())
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(first["items"][0].has("email"))
            assertEquals(listOf("receptionist"), first["items"][0]["roleCodes"].map { it.asText() })
            val second = call(get("$base/staff/on-duty").param("size", "1").param("page", "1"))
            assertEquals("second", second["items"][0]["id"].asText())
            assertFalse(second["hasNext"].asBoolean())
            val filtered = call(get("$base/staff/on-duty").param("roleCode", "housekeeper").param("size", "1"))
            assertEquals("second", filtered["items"][0]["id"].asText())
            assertFalse(filtered["hasNext"].asBoolean())
            for (role in listOf("owner", "unknown")) call(get("$base/staff/on-duty").param("roleCode", role), expected = 400)
            assertEquals(0, call(get("$base/staff/on-duty").param("roleCode", "manager"))["items"].size())
            call(get("$base/staff/on-duty").param("page", "-1"), expected = 400)
            call(get("$base/staff/on-duty").param("size", "101"), expected = 400)
            call(get("$base/staff/on-duty").param("page", "2147483647").param("size", "100"), expected = 400)
            call(get("/api/staff/accommodations/hotel-b/staff/on-duty"), operator, expected = 403)
            call(get("$base/staff/on-duty"), null, expected = 401)
            jdbc.update("delete from authorization_staff_permissions where staff_id='operator'")
            call(get("$base/staff/on-duty"), operator, expected = 403)

            fun housekeepers() = call(get("$base/staff/on-duty").param("roleCode", "housekeeper"))["items"].size()
            jdbc.update("update accommodation_staffs set is_active=false where id='second'")
            assertEquals(0, housekeepers())
            jdbc.update("update accommodation_staffs set is_active=true where id='second'")
            jdbc.update("update staff_work_shifts set ended_at=? where staff_id='second'", java.sql.Timestamp.from(clock.now))
            assertEquals(0, housekeepers())
            jdbc.update(
                "update staff_work_shifts set ended_at=null, started_at=?, expected_end_at=? where staff_id='second'",
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now),
            )
            assertEquals(0, housekeepers()) // Expired even if the expiry scheduler has not closed the row.
            jdbc.update(
                "update staff_work_shifts set started_at=?, expected_end_at=? where staff_id='second'",
                java.sql.Timestamp.from(clock.now.plusSeconds(1)),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
            )
            assertEquals(0, housekeepers())
            jdbc.update("update staff_work_shifts set started_at=? where staff_id='second'", java.sql.Timestamp.from(clock.now))
            assertEquals(1, housekeepers()) // Inclusive start, exclusive expected end.
        }

        @Test fun `supervisor appears on duty without leaking into the housekeeping pool`() {
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('manager','hotel-a','housekeeper')",
            )
            starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "manager", 4, false, clock.now))
            val supervisors = call(get("$base/staff/on-duty").param("roleCode", "manager"))["items"]
            assertEquals(1, supervisors.size())
            assertEquals("manager", supervisors[0]["id"].asText())
            assertEquals(listOf("manager"), supervisors[0]["roleCodes"].map { it.asText() })
            assertEquals(0, call(get("$base/staff/on-duty").param("roleCode", "housekeeper"))["items"].size())
            val roster = call(get("$base/staff/roster").param("roleCode", "manager"))["items"]
            assertTrue(roster[0]["onDuty"].asBoolean())
            jdbc.update(
                "update staff_work_shifts set started_at=?, expected_end_at=? where staff_id='manager'",
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now),
            )
            assertEquals(0, call(get("$base/staff/on-duty").param("roleCode", "manager"))["items"].size())
            assertFalse(call(get("$base/staff/roster").param("roleCode", "manager"))["items"][0]["onDuty"].asBoolean())
        }

        @Test fun `roster includes off duty employees orders on duty first and filters before paging`() {
            jdbc.update(
                "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('operator','hotel-a','receptionist'), ('second','hotel-a','housekeeper'), ('manager','hotel-a','housekeeper')",
            )
            jdbc.update("update accommodation_staffs set name='Ánh Đào' where id='second'")
            val first = call(get("$base/staff/roster").param("size", "1"), operator)
            assertEquals("operator", first["items"][0]["id"].asText())
            assertTrue(first["items"][0]["onDuty"].asBoolean())
            assertTrue(first["hasNext"].asBoolean())
            assertFalse(first["items"][0].has("email"))
            val second = call(get("$base/staff/roster").param("page", "1").param("size", "1"))
            assertEquals("second", second["items"][0]["id"].asText())
            assertFalse(second["items"][0]["onDuty"].asBoolean())
            assertTrue(second["hasNext"].asBoolean()) // Off-duty supervisor follows the named employee.
            val supervisors = call(get("$base/staff/roster").param("roleCode", "manager"))["items"]
            assertEquals(1, supervisors.size())
            assertEquals("manager", supervisors[0]["id"].asText())
            assertEquals(listOf("manager"), supervisors[0]["roleCodes"].map { it.asText() })
            assertFalse(supervisors[0]["onDuty"].asBoolean())
            val filtered =
                call(
                    get(
                        "$base/staff/roster",
                    ).param("name", " ANH DAO ").param("roleCode", "housekeeper").param("onDuty", "false").param("size", "1"),
                )
            assertEquals("second", filtered["items"][0]["id"].asText())
            assertEquals(listOf("housekeeper"), filtered["items"][0]["roleCodes"].map { it.asText() })
            assertFalse(filtered["hasNext"].asBoolean())
            assertEquals(0, call(get("$base/staff/roster").param("name", "missing"))["items"].size())
            assertEquals(3, call(get("$base/staff/roster").param("name", " "))["items"].size())
            assertEquals(1, call(get("$base/staff/roster").param("onDuty", "true"))["items"].size())
            starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", 4, false, clock.now))

            fun secondOnDuty() = call(get("$base/staff/roster").param("roleCode", "housekeeper"))["items"][0]["onDuty"].asBoolean()
            assertTrue(secondOnDuty())
            assertEquals("second", call(get("$base/staff/roster").param("size", "1"))["items"][0]["id"].asText())
            jdbc.update(
                "update staff_work_shifts set started_at=?, expected_end_at=? where staff_id='second'",
                java.sql.Timestamp.from(clock.now.minusSeconds(3600)),
                java.sql.Timestamp.from(clock.now),
            )
            assertFalse(secondOnDuty()) // Deadline applies without waiting for scheduler.
            jdbc.update(
                "update staff_work_shifts set started_at=?, expected_end_at=? where staff_id='second'",
                java.sql.Timestamp.from(clock.now.plusSeconds(1)),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)),
            )
            assertFalse(secondOnDuty())
            jdbc.update(
                "update staff_work_shifts set started_at=?, ended_at=? where staff_id='second'",
                java.sql.Timestamp.from(clock.now),
                java.sql.Timestamp.from(clock.now),
            )
            assertFalse(secondOnDuty())
            jdbc.update("update accommodation_staffs set is_active=false where id='second'")
            assertEquals(0, call(get("$base/staff/roster").param("roleCode", "housekeeper"))["items"].size())
            for (role in listOf("owner", "unknown")) call(get("$base/staff/roster").param("roleCode", role), expected = 400)
            call(get("$base/staff/roster").param("page", "-1"), expected = 400)
            call(get("$base/staff/roster").param("size", "101"), expected = 400)
            call(get("$base/staff/roster").param("page", "2147483647").param("size", "100"), expected = 400)
            call(get("$base/staff/roster"), null, expected = 401)
            call(get("/api/staff/accommodations/hotel-b/staff/roster"), operator, expected = 403)
            jdbc.update("delete from authorization_staff_permissions where staff_id='operator'")
            call(get("$base/staff/roster"), operator, expected = 403)
        }

        @Test fun `list scope Manager authority and ordinary staff delegation are enforced`() {
            assertEquals(1, call(get("$base/staff").param("name", "oper").param("active", "true"), operator)["items"].size())
            assertTrue(call(get("$base/staff").param("size", "1"))["hasNext"].asBoolean())
            call(get("$base/staff").param("size", "101"), expected = 400)
            call(get("$base/staff").param("page", "no"), expected = 400)
            call(get("/api/staff/accommodations/hotel-b/staff"), operator, expected = 403)
            call(post("$base/staff"), operator, input(), 403)
            call(post("$base/staff"), manager, input(role = "receptionist"), 201)
            jdbc.update("delete from authorization_staff_delegations where staff_id='manager'")
            call(post("$base/staff"), manager, input("next@example.test", "receptionist"), 201)
            val housekeeperPermissions =
                jdbc
                    .queryForList(
                        "select permission_code from authorization_role_template_permissions where role_code='housekeeper'",
                        String::class.java,
                    ).toSet()
            assertTrue("task.task.claim" in housekeeperPermissions)
            val created = call(post("$base/staff"), manager, input("housekeeper@example.test", "housekeeper"), 201)
            assertEquals(
                housekeeperPermissions,
                jdbc
                    .queryForList(
                        "select permission_code from authorization_staff_permissions where staff_id=?",
                        String::class.java,
                        created["id"].asText(),
                    ).toSet(),
            )
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values ('operator','hotel-a','staff.account.create')",
            )
            call(post("$base/staff"), operator, input("delegated@example.test", "housekeeper"), 403)
            housekeeperPermissions.forEach { permission ->
                jdbc.update(
                    "insert into authorization_staff_delegations(staff_id,accommodation_id,permission_code) values ('operator','hotel-a',?)",
                    permission,
                )
            }
            call(post("$base/staff"), operator, input("delegated@example.test", "housekeeper"), 201)
            jdbc.update("delete from authorization_staff_delegations where staff_id='operator'")
            call(post("$base/staff"), operator, input("revoked@example.test", "housekeeper"), 403)
            jdbc.update("delete from authorization_staff_roles where staff_id='manager'")
            call(post("$base/staff"), manager, input("former-manager@example.test", "housekeeper"), 403)
        }

        @Test fun `status denies unauthorized known and unknown staff consistently before target access`() {
            jdbc.update(
                """insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at)
            values ('foreign-staff','hotel-b','foreign@example.test','Foreign Staff',true,now(),now())""",
            )
            jdbc.update(
                """insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
            values ('foreign-staff','hotel-b',?,now(),now())""",
                LoginIdentityFixture.forStaff(jdbc, "foreign-staff", passwords.passwordHash("correct-password-123")),
            )
            for ((scope, target) in listOf(
                "hotel-a" to "second",
                "hotel-a" to "missing-staff",
                "hotel-b" to "foreign-staff",
                "hotel-b" to "missing-staff",
            )) {
                call(put("/api/staff/accommodations/$scope/staff/$target/status"), operator, mapOf("active" to false), 403)
            }
            assertEquals(2, count("select count(*) from accommodation_staffs where id in ('second','foreign-staff') and is_active=true"))
        }

        @Test fun `staff own activity needs no broad permission and cursor remains stable at equal timestamps`() {
            login("STAFF", "second@example.test", "hotel-a")
            val own = call(get("$base/activities"), operator)
            assertEquals(1, own["items"].size())
            assertEquals("operator", own["items"][0]["staffId"].asText())
            assertEquals("STAFF", own["items"][0]["targetType"].asText())
            call(get("$base/activities").param("staffId", "second"), operator, expected = 403)
            val first = call(get("$base/activities").param("size", "1"))
            val second = call(get("$base/activities").param("size", "1").param("cursor", first["nextCursor"].asText()))
            assertNotEquals(first["items"][0]["id"].asText(), second["items"][0]["id"].asText())
            call(get("$base/activities").param("cursor", "bad"), expected = 400)
        }

        @Test fun `stop shift closes once and preserves every signed-in device`() {
            val resumed = login("STAFF", "operator@example.test", "hotel-a")["accessToken"].asText()
            val stopped = call(post("$base/work-shifts/current/stop"), operator)
            assertNotNull(stopped["endedAt"])
            call(get("/api/authentication/me"), resumed)
            call(get("/api/authentication/me"), operator)
            assertEquals(1, count("select count(*) from staff_activities where staff_id='operator' and action='WORK_SHIFT_STOPPED'"))
            assertEquals(2, count("select count(*) from auth_refresh_sessions where subject_id='operator' and revoked_at is null"))
        }

        @Test fun `overtime moves the running shift end once per answer and a refreshed session follows it`() {
            var signed = login("STAFF", "second@example.test", "hotel-a")
            var token = signed["accessToken"].asText()
            val end = Instant.parse(call(get("$base/work-shifts/current"), token)["shift"]["expectedEndAt"].asText())

            fun extend(
                minutes: Int,
                expectedEndAt: Instant,
                status: Int,
                bearer: String = token,
            ) = call(
                post("$base/work-shifts/current/extend")
                    .param("minutes", "$minutes")
                    .param("expectedEndAt", expectedEndAt.toString())
                    .content(byteArrayOf(0)),
                bearer,
                expected = status,
            )
            // A shift-exempt manager has no running shift to extend; an owner never has one.
            assertEquals("STAFF_SHIFT_NOT_ACTIVE", extend(30, end, 409, manager)["code"].asText())
            extend(30, end, 403, owner)
            // The prompt shows near the end; the app keeps its session fresh until then, independent of the shift deadline.
            clock.now = end.minusSeconds(600)
            signed = call(post("/api/authentication/refresh"), null, mapOf("token" to signed["refreshToken"].asText()))
            token = signed["accessToken"].asText()
            assertEquals(clock.now.plusSeconds(900), Instant.parse(signed["expiresAt"].asText()))
            assertEquals("STAFF_SHIFT_EXTENSION_INVALID", extend(45, end, 400)["code"].asText())
            assertEquals(end.plusSeconds(3600), Instant.parse(extend(60, end, 200)["expectedEndAt"].asText()))
            // A second device answering the same prompt sees that the end already moved.
            assertEquals("STAFF_SHIFT_STALE", extend(30, end, 409)["code"].asText())
            assertEquals(end.plusSeconds(3600 + 7200), Instant.parse(extend(120, end.plusSeconds(3600), 200)["expectedEndAt"].asText()))
            assertEquals(
                listOf(
                    mapOf("minutes" to "60", "previous" to end.toString()),
                    mapOf(
                        "minutes" to "120",
                        "previous" to end.plusSeconds(3600).toString(),
                    ),
                ),
                jdbc
                    .queryForList(
                        "select details->>'minutes' as minutes, details->>'previousEndAt' as previous from staff_activities " +
                            "where staff_id='second' and action='WORK_SHIFT_EXTENDED' order by details->>'previousEndAt'",
                    ).map { it.mapValues { (_, value) -> value.toString() } },
            )
            // The session refreshed before the old end now lives past it.
            val refreshed = call(post("/api/authentication/refresh"), null, mapOf("token" to signed["refreshToken"].asText()))
            assertEquals(
                end.plusSeconds(3600 + 7200),
                Instant.parse(call(get("$base/work-shifts/current"), refreshed["accessToken"].asText())["shift"]["expectedEndAt"].asText()),
            )
            clock.now = end.plusSeconds(60)
            call(get("/api/authentication/me"), refreshed["accessToken"].asText())
        }

        @Test fun `expiry closes duty at its original end exactly once without revoking login`() {
            clock.now = clock.now.plusSeconds(4 * 3600L)
            call(get("/api/authentication/me"), operator, expected = 401)
            assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='operator' and ended_at is null"))
            clock.now = clock.now.plusSeconds(50)
            assertEquals(1, expiry.execute())
            assertEquals(0, expiry.execute())
            assertEquals(
                1,
                count(
                    "select count(*) from staff_work_shifts where staff_id='operator' and ended_at=expected_end_at and end_reason='EXPIRED'",
                ),
            )
            assertEquals(1, count("select count(*) from staff_activities where staff_id='operator' and action='WORK_SHIFT_EXPIRED'"))
            assertEquals(1, count("select count(*) from auth_refresh_sessions where subject_id='operator' and revoked_at is null"))
        }

        @Test fun `failed expiry candidate rolls back and does not starve another due shift`() {
            login("STAFF", "second@example.test", "hotel-a")
            jdbc.execute(
                "alter table staff_activities add constraint test_expiry_failure check (not (staff_id='operator' and action='WORK_SHIFT_EXPIRED'))",
            )
            try {
                clock.now = clock.now.plusSeconds(4 * 3600L)
                assertEquals(1, expiry.execute())
                assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='operator' and ended_at is null"))
                assertEquals(0, count("select count(*) from staff_activities where staff_id='operator' and action='WORK_SHIFT_EXPIRED'"))
                assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='second' and ended_at is not null"))
            } finally {
                jdbc.execute("alter table staff_activities drop constraint test_expiry_failure")
            }
            assertEquals(1, expiry.execute())
        }

        @Test fun `concurrent starts create one shift and explicit resume never extends deadline`() {
            val pool = Executors.newFixedThreadPool(2)
            val latch = CountDownLatch(1)
            try {
                val futures =
                    (1..2).map {
                        pool.submit<Boolean> {
                            latch.await()
                            try {
                                starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", 4, false, clock.now))
                                true
                            } catch (
                                e: StaffContextException,
                            ) {
                                false
                            }
                        }
                    }
                latch.countDown()
                assertEquals(1, futures.count { it.get(20, TimeUnit.SECONDS) })
                assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='second' and ended_at is null"))
                val resumed = starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", null, true, clock.now.plusSeconds(60)))
                assertEquals(clock.now.plusSeconds(4 * 3600L), resumed.expectedEndAt)
                assertThrows(StaffContextException::class.java) {
                    starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", 12, true, clock.now.plusSeconds(60)))
                }
            } finally {
                pool.shutdownNow()
            }
        }

        @Test fun `new start expires previous shift while preserving login before scheduler`() {
            clock.now = clock.now.plusSeconds(4 * 3600L)
            starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "operator", 8, false, clock.now))
            assertEquals(1, count("select count(*) from staff_work_shifts where staff_id='operator' and ended_at is null"))
            assertEquals(1, count("select count(*) from staff_activities where staff_id='operator' and action='WORK_SHIFT_EXPIRED'"))
            assertEquals(1, count("select count(*) from auth_refresh_sessions where subject_id='operator' and revoked_at is null"))
        }

        @Test fun `create and update reject email owned by inactive staff in another accommodation`() {
            jdbc.update(
                """insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at)
            values ('other-staff','hotel-b','other@example.test','Other',false,now(),now())""",
            )
            call(post("$base/staff"), body = input(" OTHER@EXAMPLE.TEST "), expected = 409)
            call(
                put("$base/staff/operator"),
                body = mapOf("name" to "Operator", "email" to " OTHER@EXAMPLE.TEST ", "phone" to null),
                expected = 409,
            )
            assertEquals(
                "operator@example.test",
                jdbc.queryForObject("select email from accommodation_staffs where id='operator'", String::class.java),
            )
        }

        @Test fun `concurrent creation in different accommodations preserves global canonical email uniqueness`() {
            val otherOwner = login("OWNER", "owner-b@example.test", null)["accessToken"].asText()
            val pool = Executors.newFixedThreadPool(2)
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            try {
                val futures =
                    listOf(
                        Triple(owner, "hotel-a", " Race@Example.Test "),
                        Triple(otherOwner, "hotel-b", "race@example.test"),
                    ).map { (token, accommodation, email) ->
                        pool.submit<Int> {
                            ready.countDown()
                            check(start.await(10, TimeUnit.SECONDS))
                            mvc
                                .perform(
                                    post(
                                        "/api/staff/accommodations/$accommodation/staff",
                                    ).header(
                                        "Authorization",
                                        "Bearer $token",
                                    ).contentType(MediaType.APPLICATION_JSON)
                                        .content(json.writeValueAsBytes(input(email))),
                                ).andReturn()
                                .response.status
                        }
                    }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                assertEquals(listOf(201, 409), futures.map { it.get(20, TimeUnit.SECONDS) }.sorted())
                assertEquals(1, count("select count(*) from accommodation_staffs where email='race@example.test'"))
                assertEquals(
                    1,
                    count(
                        "select count(*) from auth_staff_credentials c join accommodation_staffs s on s.id=c.staff_id where s.email='race@example.test'",
                    ),
                )
                assertEquals(
                    1,
                    count(
                        "select count(*) from authorization_staff_access a join accommodation_staffs s on s.id=a.staff_id where s.email='race@example.test'",
                    ),
                )
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `nanosecond clock returns exactly the persisted shift deadline through resume`() {
            clock.now = Instant.parse("2026-09-06T12:00:00.123456789Z")
            val started = starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", 4, false, clock.now))
            val resumed = starts.execute(StartOrResumeWorkShiftCommand("hotel-a", "second", null, true, clock.now.plusSeconds(60)))
            assertEquals(started.startedAt, resumed.startedAt)
            assertEquals(started.expectedEndAt, resumed.expectedEndAt)
            assertEquals(Instant.parse("2026-09-06T16:00:00.123456Z"), resumed.expectedEndAt)
            assertEquals(
                started.expectedEndAt,
                jdbc
                    .queryForObject(
                        "select expected_end_at from staff_work_shifts where id=?",
                        java.sql.Timestamp::class.java,
                        started.id,
                    )!!
                    .toInstant(),
            )
        }
    }
