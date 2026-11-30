package com.diid.stayflow.configuration

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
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
@Import(ConfigurationPostgresIntegrationTest.TestAdapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ConfigurationPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val clock: TestClock,
        private val mail: TestEmail,
        private val configurations: com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase,
        private val pms: com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase,
        private val repository: TestRepository,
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
                registry.add("configuration.app-release.publish-token") { RELEASE_TOKEN }
            }

            private const val RELEASE_TOKEN = "integration-release-token-0123456789"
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

        class TestRepository(
            private val delegate: com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository,
        ) : com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository by delegate {
            var fail = false

            override fun save(policy: com.diid.stayflow.configuration.domain.model.BusinessPolicy) {
                if (fail) {
                    throw com.diid.stayflow.configuration.domain.exception.ConfigurationFailure(
                        "CONFIGURATION_UNAVAILABLE",
                        com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind.UNAVAILABLE,
                        "Simulated storage failure",
                    )
                }
                delegate.save(policy)
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class TestAdapters {
            @Bean @Primary
            fun propertyTestClock() = TestClock()

            @Bean @Primary
            fun propertyTestEmail() = TestEmail()

            @Bean @Primary
            fun configurationTestRepository(
                @Qualifier("jpaConfigurationRepository") delegate:
                    com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository,
            ) = TestRepository(delegate)
        }

        private lateinit var owner: String
        private lateinit var staff: String
        private val base = "/api/configuration/accommodations/hotel-a"

        @BeforeEach fun seed() {
            clock.now = Instant.parse("2026-09-06T12:00:00Z")
            mail.codes.clear()
            repository.fail = false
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
                    "created_at,updated_at) values ('staff','hotel-a',?,now(),now())",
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

        @Test fun `app notices are public no-store but only Admin can publish with a current revision`() {
            val path = "/api/configuration/app-updates"
            jdbc.execute("truncate app_update_policies cascade")
            val payload =
                mapOf(
                    "version" to "0.1.11",
                    "build" to "15",
                    "notes" to "Test release",
                    "published" to true,
                    "expectedRevision" to 0,
                )
            call(get(path), null, expected = 401)
            call(put("$path/IOS"), null, payload, 401)
            for (actor in listOf(owner, staff)) {
                call(get(path), actor, expected = 403)
                call(put("$path/IOS"), actor, payload, 403)
            }
            jdbc.update(
                "insert into admins(id,name,email,password_hash,role,created_at,updated_at) values ('update-admin','Update Admin','update-admin@example.test',?,'test-only',now(),now()) on conflict(id) do update set password_hash=excluded.password_hash",
                passwords.passwordHash("correct-password-123"),
            )
            val admin = login("ADMIN", "update-admin@example.test", null)
            for (bad in listOf(
                payload - "published",
                payload + mapOf("published" to null),
                payload + mapOf("published" to "true"),
                payload - "expectedRevision",
                payload + mapOf("expectedRevision" to 0.5),
                payload + mapOf("unexpected" to true),
            )) {
                call(put("$path/IOS"), admin, bad, 400)
            }
            call(put("$path/IOS"), admin, payload)
            val response = mvc.perform(get("$path/public/IOS")).andReturn().response
            assertEquals(200, response.status)
            assertEquals("no-store", response.getHeader("Cache-Control"))
            assertEquals("0.1.11", json.readTree(response.contentAsString)["policy"]["version"].asText())
            call(put("$path/IOS"), admin, payload, 409)
            call(put("$path/IOS"), admin, payload + mapOf("expectedRevision" to 1, "published" to false))
            assertTrue(call(get("$path/public/IOS"), null)["policy"].isNull)
            assertEquals(2, jdbc.queryForObject("select count(*) from app_update_policy_history", Int::class.java))
        }

        @Test fun `release pipeline publishes the shipped build with its token only and reruns change nothing`() {
            val path = "/api/configuration/app-updates"
            jdbc.execute("truncate app_update_policies cascade")
            val release =
                mapOf(
                    "version" to "0.1.12",
                    "build" to "12.3294",
                    "url" to "itms-beta://beta.itunes.apple.com/v1/app/6819527962",
                )
            for (token in listOf(null, "wrong-token", owner)) {
                call(put("$path/releases/IOS"), token, release, 401)
            }
            call(get("$path/releases/IOS"), RELEASE_TOKEN, expected = 403)
            call(put("$path/releases/IOS"), RELEASE_TOKEN, release + mapOf("unexpected" to true), 400)
            call(put("$path/releases/IOS"), RELEASE_TOKEN, release + mapOf("url" to "https://user:pw@evil.test/x"), 400)
            call(put("$path/releases/CONSOLE"), RELEASE_TOKEN, release + mapOf("url" to "https://console.example.test/"), 400)
            assertTrue(call(get("$path/public/IOS"), null)["policy"].isNull)

            val first = call(put("$path/releases/IOS"), RELEASE_TOKEN, release)
            assertEquals(first, call(put("$path/releases/IOS"), RELEASE_TOKEN, release))
            val policy = call(get("$path/public/IOS"), null)["policy"]
            assertEquals("12.3294", policy["build"].asText())
            assertEquals("itms-beta://beta.itunes.apple.com/v1/app/6819527962", policy["storeUrl"].asText())
            assertTrue(policy["published"].asBoolean())
            assertEquals(
                listOf(mapOf("actor_id" to "release-pipeline", "action_url" to "itms-beta://beta.itunes.apple.com/v1/app/6819527962")),
                jdbc.queryForList("select actor_id, action_url from app_update_policy_history where platform='IOS'"),
            )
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

        private fun sla(
            reminder: Int = 5,
            escalation: Int = 10,
        ): Map<String, Any> = mapOf("value" to mapOf("reminderMinutes" to reminder, "escalationMinutes" to escalation))

        private val policies = "business-policies"
        private val flags = "system-flags"
        private val policyKey = "task.sla"
        private val flagKey = "task.sla.reminder_enabled"

        private fun createPolicy(
            reminder: Int = 5,
            escalation: Int = 10,
        ) {
            val payload = sla(reminder, escalation)
            call(
                post("$base/$policies"),
                body = payload + ("key" to policyKey),
                expected = 201,
            )
        }

        @Test fun `stale process threshold catalog cannot erase another saved step change`() {
            val key = "process.monitoring"

            fun entry(
                step: String,
                seconds: Int,
            ) = mapOf(
                "processId" to "Process_Checkout",
                "processVersion" to 2,
                "elementId" to step,
                "metricType" to "PROCESSING",
                "thresholdSeconds" to seconds,
            )
            policy(key, mapOf("revision" to 1, "entries" to listOf(entry("inspect", 180))))
            policy(key, mapOf("revision" to 2, "entries" to listOf(entry("inspect", 240))), "update")
            val stale =
                call(
                    put("$base/$policies/$key"),
                    body = mapOf("value" to mapOf("revision" to 2, "entries" to listOf(entry("inspect", 180), entry("settle", 120)))),
                    expected = 409,
                )
            assertEquals("CONFIGURATION_STALE_VERIFICATION", stale["code"].asText())
            val current = call(get("$base/$policies/$key"))["value"]
            assertEquals(2, current["revision"].asInt())
            assertEquals(240, current["entries"][0]["thresholdSeconds"].asInt())
            assertEquals(1, current["entries"].size())
            val refreshed = policy(key, mapOf("revision" to 3, "entries" to listOf(entry("inspect", 240), entry("settle", 120))), "update")
            assertEquals(2, refreshed["value"]["entries"].size())
        }

        @Test fun `post clean inspection configuration requires an active capable manager on every write`() {
            val key = "task.housekeeping"
            val payload: Map<String, Any> =
                mapOf("value" to mapOf("scheduled" to false, "intervalDays" to 1, "serviceAt" to "10:00", "inspectionRequired" to true))
            val path = "$base/$policies"
            val before = mail.codes.size
            assertEquals(
                "CONFIGURATION_INSPECTION_MANAGER_REQUIRED",
                call(post(path), body = payload + ("key" to key), expected = 409)["code"].asText(),
            )
            assertEquals(before, mail.codes.size)
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','manager')")
            jdbc.update("update staff_work_shifts set ended_at=? where staff_id='staff'", java.sql.Timestamp.from(clock.now))
            jdbc.update("delete from authorization_staff_permissions where staff_id='staff' and permission_code='task.evidence.read'")
            // Manager authority comes from current membership, so removing a direct grant cannot lower it.
            val manager = call(get("/api/authorization/accommodations/hotel-a/me"), token = staff)
            assertTrue(manager["permissionCodes"].any { it.asText() == "task.evidence.read" })
            // Losing the manager role must fail the current staffing check before writing.
            jdbc.update("delete from authorization_staff_roles where staff_id='staff' and role_code='manager'")
            assertEquals(
                "CONFIGURATION_INSPECTION_MANAGER_REQUIRED",
                call(
                    post("$base/$policies"),
                    body =
                        payload + ("key" to key),
                    expected = 409,
                )["code"].asText(),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from business_policies where key='task.housekeeping'", Int::class.java))
            jdbc.update("insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values ('staff','hotel-a','manager')")
            val created = call(post("$base/$policies"), body = payload + ("key" to key), expected = 201)
            assertTrue(created["value"]["inspectionRequired"].asBoolean())
            jdbc.update("update accommodation_staffs set is_active=false where id='staff'")
            val disabled: Map<String, Any> =
                mapOf("value" to mapOf("scheduled" to false, "intervalDays" to 1, "serviceAt" to "10:00", "inspectionRequired" to false))
            call(put("$base/$policies/$key"), body = disabled)
        }

        @Test fun `Direct CRUD feeds the public reader and deletes restore defaults within each scope`() {
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .TaskSlaConfigurationResult(5, 10, true),
                configurations.execute("hotel-a"),
            )
            assertFalse(call(get("$base/$policies/$policyKey"))["stored"].asBoolean())
            assertEquals(5, call(get("$base/$policies/catalog"))["defaultValue"]["reminderMinutes"].asInt())
            createPolicy(2, 7)
            assertEquals(2, configurations.execute("hotel-a").reminderMinutes)
            assertEquals(5, configurations.execute("hotel-b").reminderMinutes)
            val value = mapOf<String, Any>("enabled" to false)
            call(post("$base/$flags"), body = value + ("key" to flagKey), expected = 201)
            assertFalse(configurations.execute("hotel-a").reminderEnabled)
            val updated = sla(3, 9)
            call(put("$base/$policies/$policyKey"), body = updated)
            assertEquals(9, configurations.execute("hotel-a").escalationMinutes)
            val enabled = mapOf<String, Any>("enabled" to true)
            call(put("$base/$flags/$flagKey"), body = enabled)
            assertTrue(configurations.execute("hotel-a").reminderEnabled)
            assertEquals(
                "DEFAULT",
                call(delete("$base/$policies/$policyKey"), body = emptyMap<String, String>())["source"].asText(),
            )
            call(delete("$base/$flags/$flagKey"), body = emptyMap<String, String>())
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .TaskSlaConfigurationResult(5, 10, true),
                configurations.execute("hotel-a"),
            )
            assertEquals(0, jdbc.queryForObject("select count(*) from business_policies", Int::class.java))
            assertEquals(0, jdbc.queryForObject("select count(*) from system_flags", Int::class.java))
        }

        @Test fun `a policy row left by a retired key is ignored and cannot be read or written`() {
            // `V0_1_29` keeps the `stay.checkout_inspection` rows for the previous release; this release must not see them.
            jdbc.update(
                "insert into business_policies(id,accommodation_id,key,value,created_at,updated_at) " +
                    "values ('legacy-inspection','hotel-a','stay.checkout_inspection','{\"required\":false}'::jsonb,now(),now())",
            )
            val listed = call(get("$base/$policies"))
            assertEquals(14, listed.size())
            assertTrue(listed.none { it["key"].asText() == "stay.checkout_inspection" })
            assertTrue(listed.all { it["source"].asText() == "DEFAULT" && !it["stored"].asBoolean() })
            assertEquals(14, call(get("$base/$policies/catalog"))["entries"].size())
            assertEquals(30, pms.execute("hotel-a").bookingHold.holdMinutes)
            call(get("$base/$policies/stay.checkout_inspection"), expected = 400)
            call(
                post("$base/$policies"),
                body = mapOf("key" to "stay.checkout_inspection", "value" to mapOf("required" to true)),
                expected = 400,
            )
            assertEquals(
                "{\"required\": false}",
                jdbc.queryForObject("select value::text from business_policies where id='legacy-inspection'", String::class.java),
            )
        }

        @Test fun `direct writes require no OTP while duplicate creates remain conflicts`() {
            val deliveries = mail.codes.size
            createPolicy(2, 7)
            call(post("$base/$policies"), body = sla(3, 8) + ("key" to policyKey), expected = 409)
            call(put("$base/$policies/$policyKey"), body = sla(4, 9))
            assertEquals(4, configurations.execute("hotel-a").reminderMinutes)
            assertEquals(deliveries, mail.codes.size)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java),
            )
        }

        @Test fun `strict JSON rejects unknown keys fields fractions strings booleans and invalid intervals before writing`() {
            val invalidValues =
                listOf<Any>(
                    mapOf("reminderMinutes" to "2", "escalationMinutes" to 7),
                    mapOf("reminderMinutes" to 2.0, "escalationMinutes" to 7),
                    mapOf("reminderMinutes" to true, "escalationMinutes" to 7),
                    mapOf("reminderMinutes" to 2, "escalationMinutes" to 7, "extra" to 1),
                    mapOf("reminderMinutes" to 2),
                    mapOf("reminderMinutes" to 0, "escalationMinutes" to 7),
                    mapOf("reminderMinutes" to 7, "escalationMinutes" to 7),
                    mapOf("reminderMinutes" to 2, "escalationMinutes" to 2147483648L),
                )
            for (value in invalidValues) {
                call(
                    post("$base/$policies"),
                    body = mapOf("value" to value, "key" to policyKey),
                    expected = 400,
                )
            }
            call(post("$base/$policies"), body = sla() + mapOf("extra" to true, "key" to policyKey), expected = 400)
            call(post("$base/$policies"), body = sla() + ("key" to "unknown"), expected = 400)
            call(post("$base/$flags"), body = mapOf("enabled" to "false", "key" to flagKey), expected = 400)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java),
            )
        }

        @Test fun `direct policy changes enforce Owner scope and current staff grants`() {
            call(get("/api/configuration/accommodations/hotel-b/$policies"), expected = 404)
            call(get("/api/configuration/accommodations/hotel-b/$policies"), staff, expected = 404)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='configuration.business_policy.create'",
            )
            call(post("$base/$policies"), staff, sla() + ("key" to policyKey), expected = 403)
            call(post("$base/$policies"), body = sla() + ("key" to policyKey), expected = 201)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and permission_code='configuration.business_policy.read'",
            )
            call(get("$base/$policies"), staff, expected = 403)
        }

        @Test fun `direct write failure rolls back and permits explicit retry`() {
            repository.fail = true
            call(post("$base/$policies"), body = sla(2, 7) + ("key" to policyKey), expected = 503)
            assertEquals(0, jdbc.queryForObject("select count(*) from business_policies", Int::class.java))
            repository.fail = false
            call(post("$base/$policies"), body = sla(2, 7) + ("key" to policyKey), expected = 201)
        }

        @Test fun `two actors concurrently creating absent key cannot overwrite each other`() {
            val first = sla(2, 7)
            val second = sla(3, 8)
            val ready = CountDownLatch(2)
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)

            fun status(
                token: String,
                body: Any,
            ): Int {
                ready.countDown()
                check(start.await(10, TimeUnit.SECONDS))
                return mvc
                    .perform(
                        post(
                            "$base/$policies",
                        ).header(
                            "Authorization",
                            "Bearer $token",
                        ).contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsBytes(body)),
                    ).andReturn()
                    .response.status
            }
            try {
                val a = pool.submit<Int> { status(owner, first + ("key" to policyKey)) }
                val b = pool.submit<Int> { status(staff, second + ("key" to policyKey)) }
                assertTrue(ready.await(10, TimeUnit.SECONDS))
                start.countDown()
                val results = listOf(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS))
                assertEquals(1, results.count { it == 201 }, results.toString())
                assertTrue(results.any { it == 409 }, results.toString())
                assertEquals(1, jdbc.queryForObject("select count(*) from business_policies", Int::class.java))
            } finally {
                start.countDown()
                pool.shutdownNow()
            }
        }

        @Test fun `invalid persisted SLA is reported as unavailable rather than silently using defaults`() {
            jdbc.update(
                "insert into business_policies values ('bad','hotel-a','task.sla'," +
                    "'{\"reminderMinutes\":\"2\",\"escalationMinutes\":7}',now(),now())",
            )
            assertThrows(com.diid.stayflow.configuration.application.result.TaskSlaConfigurationUnavailable::class.java) {
                configurations.execute("hotel-a")
            }
        }

        @Test fun `direct typed requests reject null missing and cross resource fields`() {
            for (body in listOf(mapOf("value" to null), mapOf("enabled" to false), sla() + ("enabled" to false), emptyMap<String, Any>())) {
                call(post("$base/$policies"), body = body + ("key" to policyKey), expected = 400)
            }
            for (body in listOf(mapOf("enabled" to null), mapOf("enabled" to 0), sla(), sla() + ("enabled" to false))) {
                call(post("$base/$flags"), body = body + ("key" to flagKey), expected = 400)
            }
            call(post("$base/$policies"), body = sla(), expected = 400)
            call(post("$base/$policies"), body = sla() + ("key" to null), expected = 400)
            call(post("$base/$policies"), body = sla() + ("key" to 7), expected = 400)
            createPolicy()
            call(delete("$base/$policies/$policyKey"), body = emptyMap<String, Any>())
            assertEquals(5, configurations.execute("hotel-a").reminderMinutes)
        }

        private fun policy(
            key: String,
            value: Map<String, Any?>,
            operation: String = "create",
            token: String = owner,
        ): JsonNode {
            val payload = mapOf("value" to value)
            return when (operation) {
                "create" -> call(post("$base/$policies"), token, payload + ("key" to key), 201)
                else -> call(put("$base/$policies/$key"), token, payload)
            }
        }

        private val einvoice =
            mapOf(
                "issueMode" to "PROVIDER_API",
                "provider" to "MISA",
                "providerMode" to "SANDBOX",
                "sellerName" to "  Hotel A Co., Ltd  ",
                "sellerTaxCode" to "0101234567",
                "sellerAddress" to "1 Trang Tien, Ha Noi",
                "sellerPhone" to "+84 24 3825 1234",
                "sellerEmail" to "billing@hotel-a.test",
                "sellerBankAccount" to "0123456789",
                "sellerBankName" to "VCB",
                "serial" to "1C26TYY",
                "template" to "1",
            )

        @Test fun `PMS policy keys list defaults and direct CRUD feed the public PMS reader per scope`() {
            val defaults = pms.execute("hotel-a")
            assertEquals(30, defaults.bookingHold.holdMinutes)
            assertEquals(25, defaults.bookingDeposit.percent)
            assertEquals(java.time.LocalTime.of(14, 0), defaults.stayCheckInOut.checkIn)
            assertEquals("OFF", defaults.cashShiftMode.mode)
            assertEquals(java.time.LocalTime.of(6, 0), defaults.cashShiftMode.businessDayClosesAt)
            assertEquals(java.time.LocalTime.of(22, 0), defaults.stayOvernight.start)
            assertEquals(java.time.LocalTime.NOON, defaults.stayOvernight.end)
            val listed = call(get("$base/$policies"))
            assertEquals(14, listed.size())
            assertEquals("task.sla", listed[0]["key"].asText())
            assertTrue(listed.all { it["source"].asText() == "DEFAULT" && !it["stored"].asBoolean() })
            val catalog = call(get("$base/$policies/catalog"))
            assertEquals("task.sla", catalog["key"].asText())
            assertEquals(14, catalog["entries"].size())
            val holdDefault = catalog["entries"].first { it["key"].asText() == "booking.hold" }["defaultValue"]
            assertEquals(30, holdDefault["holdMinutes"].asInt())
            assertEquals(1, call(get("$base/$flags/catalog"))["entries"].size())
            val einvoiceDefault = call(get("$base/$policies/einvoice.config"))
            assertEquals("DEFAULT", einvoiceDefault["source"].asText())
            assertTrue(einvoiceDefault["value"]["provider"].isNull)

            val hold = policy("booking.hold", mapOf("holdMinutes" to 45))
            assertEquals("STORED", hold["source"].asText())
            assertEquals(45, hold["value"]["holdMinutes"].asInt())
            policy("tax.vat", mapOf("enabled" to true, "percent" to 10), token = staff)
            assertEquals(40, policy("booking.deposit", mapOf("enabled" to true, "percent" to 40))["value"]["percent"].asInt())
            val invoice = policy("einvoice.config", einvoice)
            assertEquals("Hotel A Co., Ltd", invoice["value"]["sellerName"].asText())
            assertEquals(
                "Hotel A Co., Ltd",
                json
                    .readTree(
                        jdbc.queryForObject(
                            "select value::text from business_policies where accommodation_id='hotel-a' and key='einvoice.config'",
                            String::class.java,
                        ),
                    )["sellerName"]
                    .asText(),
            )
            val exists =
                call(
                    post("$base/$policies"),
                    body =
                        mapOf("key" to "tax.vat", "value" to mapOf("enabled" to true, "percent" to 5)),
                    expected = 409,
                )
            assertEquals("CONFIGURATION_KEY_EXISTS", exists["code"].asText())
            // The overnight window ends the next day, so its end must come before its start on the clock.
            val daytime =
                call(
                    post("$base/$policies"),
                    body = mapOf("key" to "stay.overnight", "value" to mapOf("start" to "08:00", "end" to "12:00")),
                    expected = 400,
                )
            assertEquals("end", daytime["params"]["field"].asText())

            val stored = pms.execute("hotel-a")
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .BookingHoldPolicy(45),
                stored.bookingHold,
            )
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .VatPolicy(true, 10),
                stored.vat,
            )
            assertEquals(40, stored.bookingDeposit.percent)
            assertEquals("PROVIDER_API", stored.einvoiceConfig.issueMode)
            assertEquals("MISA", stored.einvoiceConfig.provider)
            assertEquals("0101234567", stored.einvoiceConfig.sellerTaxCode)
            assertEquals(defaults.staySurcharge, stored.staySurcharge)
            assertEquals(defaults.identityRetention, stored.identityRetention)
            assertEquals(defaults, pms.execute("hotel-b"))
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .TaskSlaConfigurationResult(5, 10, true),
                configurations.execute("hotel-a"),
            )
            assertEquals(4, call(get("$base/$policies")).count { it["stored"].asBoolean() })

            policy("tax.vat", mapOf("enabled" to false, "percent" to 5), "update")
            policy("einvoice.config", einvoice + ("provider" to null) + ("issueMode" to "MANUAL_DRAFT"), "update")
            assertEquals(
                com.diid.stayflow.configuration.application.result
                    .VatPolicy(false, 5),
                pms.execute("hotel-a").vat,
            )
            assertNull(pms.execute("hotel-a").einvoiceConfig.provider)
            val deleted = call(delete("$base/$policies/booking.hold"), body = emptyMap<String, String>())
            assertEquals("DEFAULT", deleted["source"].asText())
            assertEquals(30, deleted["value"]["holdMinutes"].asInt())
            assertEquals(defaults.bookingHold, pms.execute("hotel-a").bookingHold)
            call(
                put("$base/$policies/booking.hold"),
                body =
                    mapOf("value" to mapOf("holdMinutes" to 5)),
                expected = 404,
            )
            assertEquals(3, jdbc.queryForObject("select count(*) from business_policies", Int::class.java))
        }

        @Test fun `PMS policy values reject unknown fields bounds and cross key shapes naming the field before writing`() {
            val cases =
                listOf(
                    Triple("booking.hold", mapOf("holdMinutes" to 30, "extra" to 1), "extra"),
                    Triple("booking.hold", mapOf("holdMinutes" to 30, "noShowAfterHours" to 6), "noShowAfterHours"),
                    Triple("booking.hold", mapOf("holdMinutes" to 0), "holdMinutes"),
                    Triple("booking.deposit", mapOf("enabled" to true, "percent" to 101), "percent"),
                    Triple("booking.hold", mapOf("reminderMinutes" to 5, "escalationMinutes" to 10), "reminderMinutes"),
                    Triple("tax.vat", mapOf("enabled" to true, "percent" to 101), "percent"),
                    Triple("tax.vat", mapOf("enabled" to "true", "percent" to 8), "enabled"),
                    Triple("tax.vat", mapOf("enabled" to true, "percent" to 8.5), "percent"),
                    Triple("einvoice.config", einvoice + ("sellerTaxCode" to "ABC"), "sellerTaxCode"),
                    Triple("einvoice.config", einvoice + ("provider" to "VNPT"), "provider"),
                    Triple("einvoice.config", einvoice - "template", "template"),
                    Triple("stay.check_in_out", mapOf("checkIn" to "25:00", "checkOut" to "12:00"), "checkIn"),
                    Triple("finance.cash_shift_mode", mapOf("mode" to "WEEKLY", "businessDayClosesAt" to "06:00"), "mode"),
                    Triple("finance.cash_shift_mode", mapOf("mode" to "DAILY", "businessDayClosesAt" to "13:00"), "businessDayClosesAt"),
                    Triple("finance.cash_shift_mode", mapOf("mode" to "DAILY"), "businessDayClosesAt"),
                )
            for ((key, value, field) in cases) {
                val failure = call(post("$base/$policies"), body = mapOf("value" to value, "key" to key), expected = 400)
                assertEquals("CONFIGURATION_INVALID_INPUT", failure["code"].asText(), "$key $value")
                assertEquals(field, failure["params"]["field"].asText(), "$key $value")
            }
            call(post("$base/$policies"), body = mapOf("key" to "tax.vat", "value" to listOf(1)), expected = 400)
            call(post("$base/$policies"), body = mapOf("key" to "tax.vat", "enabled" to true), expected = 400)
            call(post("$base/$flags"), body = mapOf("key" to "tax.vat", "enabled" to true), expected = 400)
            call(get("$base/$policies/stay.unknown"), expected = 400)
            jdbc.update(
                "delete from authorization_staff_permissions where staff_id='staff' and " +
                    "permission_code='configuration.business_policy.create'",
            )
            call(
                post("$base/$policies"),
                staff,
                mapOf("key" to "tax.vat", "value" to mapOf("enabled" to true, "percent" to 8)),
                expected = 403,
            )
            call(get("/api/configuration/accommodations/hotel-b/$policies/tax.vat"), expected = 404)
            assertEquals(
                0,
                jdbc.queryForObject("select count(*) from auth_challenges where purpose='ACTION_VERIFICATION'", Int::class.java),
            )
        }

        @Test fun `invalid persisted PMS policy is reported as unavailable rather than silently using defaults`() {
            jdbc.update(
                "insert into business_policies values ('bad','hotel-a','tax.vat'," +
                    "'{\"enabled\":true,\"percent\":\"8\"}',now(),now())",
            )
            assertThrows(com.diid.stayflow.configuration.application.result.PmsPoliciesUnavailable::class.java) {
                pms.execute("hotel-a")
            }
        }
    }
