package com.diid.stayflow.audit

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.IdentityPostgresIntegrationTest
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.Base64

@SpringBootTest(
    properties = [
        "task.deadlines.enabled=false",
        "staff.work-shift.expiry-enabled=false",
        "notification.push.enabled=false",
        "communication.runtime.scheduling-enabled=false",
    ],
)
@AutoConfigureMockMvc
@Import(IdentityPostgresIntegrationTest.TestAdapters::class)
@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class AuditHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mail: IdentityPostgresIntegrationTest.TestEmail,
        private val clock: IdentityPostgresIntegrationTest.TestClock,
        private val writer: RecordAuditEventUseCase,
        private val manager: PlatformTransactionManager,
    ) {
        private lateinit var owner: String
        private lateinit var allowed: String
        private lateinit var denied: String
        private lateinit var localId: String
        private lateinit var foreignId: String

        @BeforeEach fun seed() {
            clock.now = NOW
            mail.deliveries.clear()
            mail.fail = false
            jdbc.execute("TRUNCATE accommodation_owner, auth_login_identities, auth_refresh_sessions,auth_challenges CASCADE")
            val hash = passwords.passwordHash("correct-password-123")
            for (suffix in listOf("a", "b")) {
                val email = "owner-$suffix@example.test"
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?, ?, ?, 'Synthetic owner', true, now(), now())",
                    "owner-$suffix",
                    email,
                    LoginIdentityFixture.forEmail(jdbc, email, hash),
                )
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?, ?, 'Hotel', ?, 'test', 'active', 'StayFlow', now(), now())",
                    "hotel-$suffix",
                    "owner-$suffix",
                    "AUDIT-$suffix",
                )
            }
            for (id in listOf("allowed", "denied")) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at,updated_at) " +
                        "values (?,'hotel-a',?, ?,true,now(),now())",
                    id,
                    "$id@example.test",
                    id,
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at) " +
                        "values (?,'hotel-a',?,now(),now())",
                    id,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) " +
                        "values (?,'hotel-a',0,now(),now())",
                    id,
                )
            }
            jdbc.update(
                "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) " +
                    "values ('allowed','hotel-a','audit.event.read')",
            )
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test")
            allowed = login("STAFF", "allowed@example.test")
            denied = login("STAFF", "denied@example.test")
            TransactionTemplate(manager).executeWithoutResult {
                for (suffix in listOf("a", "b")) {
                    writer.execute(
                        RecordAuditEventCommand(
                            "hotel-$suffix",
                            "service.cash_received",
                            "OWNER",
                            "owner-$suffix",
                            "service_order",
                            "order-$suffix",
                            NOW,
                            details = mapOf("amount" to 30000),
                        ),
                    )
                }
            }
            localId = jdbc.queryForObject("select id from hotel_audit_events where target_id='order-a'", String::class.java)!!
            foreignId = jdbc.queryForObject("select id from hotel_audit_events where target_id='order-b'", String::class.java)!!
        }

        @Test fun `real API grants owners and explicitly permitted staff only within their hotel`() {
            for (token in listOf(owner, allowed)) {
                val list = read("$BASE?from=$FROM&to=$TO", token, 200)
                assertTrue(list["items"].any { it["id"].asText() == localId })
                assertTrue(list["items"].none { it["id"].asText() == foreignId })
                assertEquals(localId, read("$BASE/$localId", token, 200)["id"].asText())
                read("$BASE/$foreignId", token, 404)
                read("$BASE/catalog", token, 200)
                assertEquals(
                    1,
                    read("$BASE?from=$FROM&to=$TO&search=nhan%20tien&searchActions=service.cash_received", token, 200)["items"].size(),
                )
                assertEquals(0, read("$BASE?from=$FROM&to=$TO&search=order-a", token, 200)["items"].size())
                assertEquals(
                    0,
                    read(
                        "$BASE?from=$FROM&to=$TO&search=nhan%20tien&searchActions=service.cash_received&actions=task.created",
                        token,
                        200,
                    )["items"].size(),
                )
                read("/api/audit/accommodations/hotel-b/events?from=$FROM&to=$TO", token, 403)
                read("/api/audit/accommodations/hotel-b/events/$foreignId", token, 403)
                read("/api/audit/accommodations/hotel-b/events/catalog", token, 403)
            }
            for (suffix in listOf("?from=$FROM&to=$TO", "/$localId", "/catalog")) {
                read(BASE + suffix, denied, 403)
                assertEquals("AUTHENTICATION_FAILED", read(BASE + suffix, null, 401)["code"].asText())
                assertEquals("AUTHENTICATION_FAILED", read(BASE + suffix, "invalid-token", 401)["code"].asText())
            }
            jdbc.update("delete from authorization_staff_permissions where staff_id='allowed' and permission_code='audit.event.read'")
            jdbc.update("update authorization_staff_access set revision=revision+1 where staff_id='allowed'")
            read("$BASE/$localId", allowed, 403)
        }

        @Test fun `malformed query values consistently return bad request`() {
            for (query in listOf(
                "from=bad&to=$TO",
                "from=$FROM",
                "from=$FROM&to=$TO&size=not-a-number",
                "from=$FROM&to=$TO&size=101",
                "from=$FROM&to=$TO&beforeId=orphan",
                "from=$FROM&to=$TO&actorType=ADMIN",
                "from=2026-01-01T00:00:00Z&to=2027-01-02T00:00:01Z",
            )) {
                val error = read("$BASE?$query", owner, 400)
                assertEquals("AUDIT_INVALID_INPUT", error["code"].asText())
            }
        }

        private fun read(
            path: String,
            token: String?,
            status: Int,
        ): JsonNode {
            val request = get(path)
            token?.let { request.header("Authorization", "Bearer $it") }
            val response = mvc.perform(request).andReturn().response
            assertEquals(status, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun login(
            type: String,
            email: String,
        ): String {
            val credentials =
                mapOf(
                    "type" to type,
                    "email" to email,
                    "password" to "correct-password-123",
                    "accommodationId" to if (type == "STAFF") "hotel-a" else null,
                )
            val challengeResponse =
                mvc
                    .perform(
                        post(
                            "/api/authentication/otp/request",
                        ).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(credentials)),
                    ).andReturn()
                    .response
            assertEquals(200, challengeResponse.status, challengeResponse.contentAsString)
            val challenge = json.readTree(challengeResponse.contentAsString)["challengeId"].asText()
            val code = mail.deliveries.last { it.email == email }.code
            val signed =
                mvc
                    .perform(
                        post("/api/authentication/otp/verify").contentType(MediaType.APPLICATION_JSON).content(
                            json.writeValueAsBytes(
                                mapOf("challengeId" to challenge, "code" to code),
                            ),
                        ),
                    ).andReturn()
                    .response
            assertEquals(200, signed.status, signed.contentAsString)
            val token = json.readTree(signed.contentAsString)["accessToken"].asText()
            if (type == "STAFF") startFixtureDuty(mvc, json, token)
            return token
        }

        companion object {
            private val NOW = Instant.parse("2026-10-18T03:00:00Z")
            private const val FROM = "2026-10-18T00:00:00Z"
            private const val TO = "2026-10-19T00:00:00Z"
            private const val BASE = "/api/audit/accommodations/hotel-a/events"

            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
            }
        }
    }
