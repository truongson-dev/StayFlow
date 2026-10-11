package com.diid.stayflow.analytic

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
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
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

/** DiFlow's alert through the real route, recipients, both inboxes and push dispatch. */
@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Import(BottleneckAlertHttpPostgresIntegrationTest.Adapters::class, CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class BottleneckAlertHttpPostgresIntegrationTest
    @Autowired
    constructor(
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val dispatcher: DispatchPushNotificationsUseCase,
        private val transport: CapturePush,
    ) {
        companion object {
            private const val ALERT_TOKEN = "bottleneck-alert-test-token"

            @JvmStatic @DynamicPropertySource
            fun properties(r: DynamicPropertyRegistry) {
                r.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                r.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                r.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                r.add("spring.datasource.hikari.maximum-pool-size") { "2" }
                r.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                r.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                r.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                r.add("reservation.guest-app-url") { "https://guest.example.test/stay" }
                r.add("task.deadlines.enabled") { "false" }
                r.add("communication.runtime.scheduling-enabled") { "false" }
                r.add("notification.runtime.scheduling-enabled") { "false" }
                r.add("staff.work-shift.expiry-enabled") { "false" }
                r.add("analytic.diflow.bottleneck-alert.access-token") { ALERT_TOKEN }
            }
        }

        class CapturePush : AndroidPushTransport {
            val sent = CopyOnWriteArrayList<Pair<Notification, PushDevice>>()

            override fun send(
                intent: Notification,
                device: PushDevice,
            ): PushSendOutcome {
                sent.add(intent to device)
                return PushSendOutcome(true, "provider-test-message")
            }
        }

        @TestConfiguration(proxyBeanMethods = false)
        class Adapters {
            @Bean @Primary
            fun bottleneckAlertPush() = CapturePush()

            @Bean @Primary
            fun bottleneckAlertWakeup(): PushWakeup = PushWakeup { }
        }

        private val scope = "ba-hotel"
        private val route = "/internal/analytic/bottleneck-alerts"
        private val inbox = "/api/notification/accommodations/$scope/notifications"
        private val tokens = mutableMapOf<String, String>()

        private fun call(
            request: MockHttpServletRequestBuilder,
            bearer: String? = null,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (bearer != null) request.header("Authorization", "Bearer $bearer")
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = mvc.perform(request).andReturn().response
            assertEquals(expected, response.status, response.contentAsString)
            return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
        }

        private fun signIn(
            type: String,
            email: String,
            scope: String? = null,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), body = credentials)["challengeId"].asText()
            val proof = mapOf("challengeId" to challenge, "code" to mail.code(email))
            return call(post("/api/authentication/otp/verify"), body = proof)["accessToken"].asText()
        }

        private fun alert(
            episode: String = "episode-1",
            change: (MutableMap<String, Any?>) -> Unit = {},
        ) = mutableMapOf<String, Any?>(
            "episode_id" to episode,
            "source" to "stayflow",
            "tenant_id" to scope,
            "process_id" to "Process_GuestServiceRequest",
            "process_version" to 1,
            "status" to "RED",
            "attention_count" to 2,
            "worst" to mapOf("from_activity_id" to "a", "activity_id" to "b", "score" to 0.9),
            "opened_at" to "2026-09-19T03:00:00Z",
        ).also(change)

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Int::class.java)!!

        @BeforeEach fun seed() {
            transport.sent.clear()
            tokens.clear()
            jdbc.execute("truncate accommodation_owner,auth_refresh_sessions,auth_challenges cascade")
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values('ba-owner',?,?,'Owner',true,now(),now())",
                "ba-owner@example.test",
                LoginIdentityFixture.forEmail(jdbc, "ba-owner@example.test", hash),
            )
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                    "values(?,'ba-owner','Hotel','BA','hotel','active','EXTERNAL',now(),now())",
                scope,
            )
            // The manager is off shift on purpose; the housekeeper lacks the permission; the former manager is inactive.
            for ((id, active) in listOf("manager" to true, "housekeeper" to true, "former" to false)) {
                jdbc.update(
                    "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,created_at," +
                        "updated_at) values(?,?,?,?,?,now(),now())",
                    id,
                    scope,
                    "$id@example.test",
                    "Name $id",
                    active,
                )
                jdbc.update(
                    "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id," +
                        "created_at,updated_at) values(?,?,?,now(),now())",
                    id,
                    scope,
                    LoginIdentityFixture.forStaff(jdbc, id, hash),
                )
                jdbc.update(
                    "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                        "updated_at) values(?,?,1,now(),now())",
                    id,
                    scope,
                )
                if (id != "housekeeper") {
                    jdbc.update(
                        "insert into authorization_staff_roles(staff_id,accommodation_id,role_code) values(?,?,'manager')",
                        id,
                        scope,
                    )
                    jdbc.update(
                        "insert into authorization_staff_permissions(staff_id,accommodation_id," +
                            "permission_code) values(?,?,'analytic.process.monitor')",
                        id,
                        scope,
                    )
                }
            }
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            tokens["manager"] = signIn("STAFF", "manager@example.test", scope)
            tokens["owner"] = signIn("OWNER", "ba-owner@example.test")
            for (actor in tokens.keys) {
                call(
                    put("/api/notification/accommodations/$scope/push/devices/android-$actor"),
                    tokens[actor],
                    mapOf("token" to "synthetic-registration-token-$actor-0123456789"),
                )
            }
        }

        @Test fun `one episode notifies the owner and the off shift manager once`() {
            call(post(route), ALERT_TOKEN, alert(), 204)
            call(post(route), ALERT_TOKEN, alert(), 204)
            assertEquals(listOf("manager"), jdbc.queryForList("select staff_id from notifications", String::class.java))
            assertEquals(listOf("ba-owner"), jdbc.queryForList("select owner_id from owner_notifications", String::class.java))

            for (actor in listOf("owner", "manager")) {
                assertEquals(1, call(get("$inbox/unread-count"), tokens[actor])["count"].asInt())
                val item = call(get(inbox), tokens[actor])["items"].single()
                assertEquals("PROCESS_BOTTLENECK", item["kind"].asText())
                assertEquals("Process_GuestServiceRequest", item["processId"].asText())
                assertTrue(item["requestId"].isNull)
                assertEquals("Điểm nghẽn quy trình", item["title"].asText())
                assertTrue(item["body"].asText().endsWith(": 2 bước chậm"))
                call(post("$inbox/${item["id"].asText()}/read"), tokens[actor])
                assertEquals(0, call(get("$inbox/unread-count"), tokens[actor])["count"].asInt())
            }
            // One inbox is closed to the other identity.
            val ownerNotification = jdbc.queryForObject("select id from owner_notifications", String::class.java)
            call(post("$inbox/$ownerNotification/read"), tokens["manager"], expected = 404)

            dispatcher.execute()
            dispatcher.execute()
            assertEquals(
                setOf("manager" to "android-manager", "ba-owner" to "android-owner"),
                transport.sent
                    .map {
                        it.first.recipientId to
                            it.second.deviceId
                    }.toSet(),
            )
            assertEquals(2, transport.sent.size)

            // The slowdown ends and returns: DiFlow opens a new episode, which is a new alert.
            call(post(route), ALERT_TOKEN, alert("episode-2"), 204)
            assertEquals(2, count("owner_notifications"))
            assertEquals(2, count("notifications"))
        }

        @Test fun `a plan without process monitoring tells neither the owner nor the holders`() {
            // Process monitoring is an Operations insights feature, never part of the foundation.
            jdbc.update("delete from subscription_plan_entitlements where permission_code='analytic.process.monitor'")

            call(post(route), ALERT_TOKEN, alert(), 204)

            assertEquals(0, count("owner_notifications"))
            assertEquals(0, count("notifications"))
            dispatcher.execute()
            assertTrue(transport.sent.isEmpty())
        }

        @Test fun `alerts without the token or outside this installation are refused`() {
            assertEquals("ANALYTIC_UNAUTHENTICATED", call(post(route), body = alert(), expected = 401)["code"].asText())
            call(post(route), "wrong-token", alert(), 401)
            // An identity token is not DiFlow's token.
            call(post(route), tokens["owner"], alert(), 401)
            assertEquals(
                "ANALYTIC_INVALID_INPUT",
                call(post(route), ALERT_TOKEN, alert { it["source"] = "other-app" }, 400)["code"].asText(),
            )
            call(post(route), ALERT_TOKEN, alert { it["status"] = "GREEN" }, 400)
            call(post(route), ALERT_TOKEN, alert { it.remove("episode_id") }, 400)
            call(post(route), ALERT_TOKEN, alert { it["tenant_id"] = "unknown-hotel" }, 404)
            call(post(route), ALERT_TOKEN, alert { it["process_id"] = "Process_Unknown" }, 404)
            call(get(route), ALERT_TOKEN, expected = 403)
            assertEquals(0, count("owner_notifications"))
            assertEquals(0, count("notifications"))
        }

        @Test fun `an owner cannot open the inbox of an accommodation they do not own`() {
            val hash = passwords.passwordHash("correct-password-123")
            jdbc.update(
                "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                    "updated_at) values('ba-stranger',?,?,'Stranger',true,now()," +
                    "now())",
                "ba-stranger@example.test",
                LoginIdentityFixture.forEmail(jdbc, "ba-stranger@example.test", hash),
            )
            val stranger = signIn("OWNER", "ba-stranger@example.test")
            call(get(inbox), stranger, expected = 404)
            call(
                put("/api/notification/accommodations/$scope/push/devices/android-stranger"),
                stranger,
                mapOf("token" to "synthetic-registration-token-stranger-0123456789"),
                404,
            )
        }
    }
